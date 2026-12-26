//! Optional native PostgreSQL adapter for audited, typed business APIs.
//! Uses the existing SQL functions and RLS under the caller's verified role,
//! never a service role, dynamic SQL or a trust-me identity header.
use jsonwebtoken::{Algorithm, DecodingKey, Validation, decode, decode_header, jwk::JwkSet};
use serde_json::Value;
use sqlx::{PgPool, Postgres, Transaction, postgres::PgConnectOptions};
use std::{collections::HashSet, sync::Arc};
use uuid::Uuid;

pub struct NativeConfig {
    pub database: PgConnectOptions,
    pub issuer: String,
    pub audience: String,
    pub jwks: JwkSet,
}

#[derive(Clone)]
pub struct NativeDomain {
    pool: PgPool,
    issuer: String,
    audience: String,
    keys: Arc<JwkSet>,
}

#[derive(Debug)]
pub enum DomainError {
    Unauthorized,
    Database(sqlx::Error),
    Unavailable,
}

impl From<sqlx::Error> for DomainError {
    fn from(error: sqlx::Error) -> Self { Self::Database(error) }
}

impl NativeDomain {
    pub async fn connect(config: NativeConfig) -> Result<Self, &'static str> {
        let mut ids=HashSet::new();
        if config.jwks.keys.is_empty() || config.jwks.keys.len()>16 ||
            config.jwks.keys.iter().any(|key| key.common.key_id.as_ref().is_none_or(|id| id.is_empty() || !ids.insert(id.clone()))) {
            return Err("invalid public verification key set");
        }
        let pool=crate::database::pool(config.database,8).await.map_err(|_| "native DB unavailable")?;
        // Login role must be an authenticator with no inherited data rights or
        // privileged role membership. Grant only AUTHENTICATED on the DB host.
        let safe=sqlx::query_scalar::<_,bool>(
            "select not r.rolsuper and not r.rolbypassrls and not r.rolinherit and not r.rolcreaterole and not r.rolcreatedb
             and current_user <> 'authenticated' and pg_has_role(current_user,'authenticated','MEMBER')
             and not exists (select 1 from pg_roles x where (x.rolsuper or x.rolbypassrls or x.rolname='service_role') and pg_has_role(current_user,x.oid,'MEMBER'))
             from pg_roles r where r.rolname=current_user"
        ).fetch_one(&pool).await.map_err(|_| "native DB role could not be verified")?;
        if !safe {return Err("native DB authenticator role is overprivileged");}
        Ok(Self {pool,issuer:config.issuer,audience:config.audience,keys:Arc::new(config.jwks)})
    }

    fn verify(&self, token: &str) -> Result<Value,DomainError> {
        verify_claims(token,&self.issuer,&self.audience,&self.keys)
    }

    /// Fixed authenticated role and transaction-local claims; no pooled session
    /// may keep another user's state when the transaction is committed/dropped.
    async fn transaction(&self, token: &str) -> Result<Transaction<'_,Postgres>,DomainError> {
        let claims=self.verify(token)?;
        begin_authenticated(&self.pool,&claims).await
    }

    pub async fn snapshot(&self,token:&str,shop:Uuid) -> Result<Value,DomainError> {
        let mut tx=self.transaction(token).await?;
        let json=sqlx::query_scalar::<_,String>("select public.retail_snapshot($1::uuid)::text")
            .bind(shop.to_string()).fetch_one(&mut *tx).await?;
        let value=serde_json::from_str(&json).map_err(|_|DomainError::Unavailable)?;
        tx.commit().await?;
        Ok(value)
    }

    pub async fn post_cash(&self,token:&str,shop:Uuid,loan:Uuid,amount:i64,reference:&str)->Result<Value,DomainError>{
        let mut tx=self.transaction(token).await?;
        let id=sqlx::query_scalar::<_,String>("select public.post_cash($1::uuid,$2::uuid,$3,$4)::text")
            .bind(shop.to_string()).bind(loan.to_string()).bind(amount).bind(reference)
            .fetch_one(&mut *tx).await?;
        tx.commit().await?;
        Ok(Value::String(id))
    }
}

fn verify_claims(token:&str,issuer:&str,audience:&str,keys:&JwkSet)->Result<Value,DomainError>{
    if token.len()>8192 {return Err(DomainError::Unauthorized)}
    let header=decode_header(token).map_err(|_|DomainError::Unauthorized)?;
    // No symmetric shared client secret, algorithm negotiation, embedded JWK or
    // unverified token-derived issuer. Only registered asymmetric public keys.
    if !matches!(header.alg,Algorithm::RS256|Algorithm::ES256){return Err(DomainError::Unauthorized)}
    let kid=header.kid.ok_or(DomainError::Unauthorized)?;
    let jwk=keys.find(&kid).ok_or(DomainError::Unauthorized)?;
    let key=DecodingKey::from_jwk(jwk).map_err(|_|DomainError::Unauthorized)?;
    let mut validation=Validation::new(header.alg);
    validation.set_required_spec_claims(&["exp","iss","aud","sub"]);
    validation.set_issuer(&[issuer]);
    validation.set_audience(&[audience]);
    validation.validate_nbf=true;
    validation.leeway=15;
    let claims=decode::<Value>(token,&key,&validation).map_err(|_|DomainError::Unauthorized)?.claims;
    if claims.get("role").and_then(Value::as_str)!=Some("authenticated")
        || claims.get("sub").and_then(Value::as_str).and_then(|id|Uuid::parse_str(id).ok()).is_none()
        || !matches!(claims.get("aal").and_then(Value::as_str),Some("aal1"|"aal2")) {
        return Err(DomainError::Unauthorized);
    }
    Ok(claims)
}

async fn begin_authenticated<'a>(pool:&'a PgPool,claims:&Value)->Result<Transaction<'a,Postgres>,DomainError>{
    let sub=claims.get("sub").and_then(Value::as_str).ok_or(DomainError::Unauthorized)?;
    let encoded=serde_json::to_string(claims).map_err(|_|DomainError::Unauthorized)?;
    let mut tx=pool.begin().await?;
    // Role is a literal allowlist; no interpolation of claims into SQL.
    sqlx::query("set local role authenticated").execute(&mut *tx).await?;
    sqlx::query("set local statement_timeout = '5s'").execute(&mut *tx).await?;
    sqlx::query("set local lock_timeout = '2s'").execute(&mut *tx).await?;
    sqlx::query("select set_config('request.jwt.claims',$1,true),set_config('request.jwt.claim.sub',$2,true)")
        .bind(encoded).bind(sub).execute(&mut *tx).await?;
    Ok(tx)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::str::FromStr;
    #[test]
    fn invalid_or_unsigned_tokens_fail_closed() {
        let keys=JwkSet{keys:vec![]};
        assert!(verify_claims("bad-token","https://issuer.test","authenticated",&keys).is_err());
        assert!(verify_claims("eyJhbGciOiJub25lIn0.eyJyb2xlIjoiYXV0aGVudGljYXRlZCJ9.","https://issuer.test","authenticated",&keys).is_err());
    }

    #[test]
    fn verifies_real_asymmetric_signature_audience_and_role_when_ci_key_available() {
        let Ok(private_path)=std::env::var("EMI_TEST_RSA_PEM") else{return};
        let Ok(jwk_path)=std::env::var("EMI_TEST_JWKS") else{return};
        let pem=std::fs::read(private_path).unwrap();
        let jwks:JwkSet=serde_json::from_slice(&std::fs::read(jwk_path).unwrap()).unwrap();
        let key=jsonwebtoken::EncodingKey::from_rsa_pem(&pem).unwrap();
        let mut header=jsonwebtoken::Header::new(Algorithm::RS256);
        header.kid=Some("ci-test-key".into());
        let now=jsonwebtoken::get_current_timestamp();
        let mut claims=serde_json::json!({"sub":"10000000-0000-4000-8000-000000000002",
            "role":"authenticated","aal":"aal2","iss":"https://issuer.test",
            "aud":"authenticated","exp":now+300});
        let token=jsonwebtoken::encode(&header,&claims,&key).unwrap();
        assert!(verify_claims(&token,"https://issuer.test","authenticated",&jwks).is_ok());
        assert!(verify_claims(&token,"https://other.test","authenticated",&jwks).is_err());
        assert!(verify_claims(&token,"https://issuer.test","different",&jwks).is_err());
        claims["role"]=serde_json::json!("service_role");
        let elevated=jsonwebtoken::encode(&header,&claims,&key).unwrap();
        assert!(verify_claims(&elevated,"https://issuer.test","authenticated",&jwks).is_err());
    }
    #[tokio::test]
    async fn transaction_role_and_rls_do_not_leak_between_pooled_requests() {
        let Ok(url)=std::env::var("EMI_TEST_DATABASE_URL") else{return};
        let parsed=url::Url::parse(&url).unwrap();
        assert!(matches!(parsed.host_str(),Some("127.0.0.1"|"localhost")));
        assert_eq!(parsed.path(),"/emi_contract_test");
        let admin=sqlx::PgPool::connect(&url).await.unwrap();
        for ddl in [
            "do $$ begin if not exists(select from pg_roles where rolname='authenticated') then create role authenticated nologin; end if; end $$",
            "create role rust_contract_app login noinherit nosuperuser nobypassrls password 'fixture_native_only'",
            "grant authenticated to rust_contract_app",
            "create schema rust_contract_auth",
            "create table rust_contract_auth.tenant_rows(owner_id uuid primary key,private_note text not null)",
            "insert into rust_contract_auth.tenant_rows values('10000000-0000-4000-8000-000000000002','fixtureA'),('10000000-0000-4000-8000-000000000003','fixtureB')",
            "alter table rust_contract_auth.tenant_rows enable row level security",
            "grant usage on schema rust_contract_auth to authenticated",
            "grant select on rust_contract_auth.tenant_rows to authenticated",
            "create policy tenant_fixture on rust_contract_auth.tenant_rows to authenticated using(owner_id::text=current_setting('request.jwt.claim.sub',true))",
        ] { sqlx::query(ddl).execute(&admin).await.unwrap(); }
        let mut app_url=parsed;
        app_url.set_username("rust_contract_app").unwrap();
        app_url.set_password(Some("fixture_native_only")).unwrap();
        let pool=sqlx::postgres::PgPoolOptions::new().max_connections(1).connect(app_url.as_str()).await.unwrap();
        if let Ok(jwk_path)=std::env::var("EMI_TEST_JWKS") {
            let jwks:JwkSet=serde_json::from_slice(&std::fs::read(jwk_path).unwrap()).unwrap();
            let domain=NativeDomain::connect(NativeConfig{
                database:PgConnectOptions::from_str(app_url.as_str()).unwrap(),
                issuer:"https://issuer.test".into(),audience:"authenticated".into(),jwks:jwks.clone(),
            }).await.expect("least-privilege authenticator accepted");
            domain.pool.close().await;
            assert!(NativeDomain::connect(NativeConfig{
                database:PgConnectOptions::from_str(&url).unwrap(),
                issuer:"https://issuer.test".into(),audience:"authenticated".into(),jwks,
            }).await.is_err(),"superuser rejected");
        }

        let claims=serde_json::json!({"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"});
        let mut first=begin_authenticated(&pool,&claims).await.unwrap();
        let rows=sqlx::query_scalar::<_,String>("select private_note from rust_contract_auth.tenant_rows").fetch_all(&mut *first).await.unwrap();
        assert_eq!(rows,vec!["fixtureA"]);
        first.commit().await.unwrap();
        let current=sqlx::query_scalar::<_,String>("select current_user::text").fetch_one(&pool).await.unwrap();
        assert_eq!(current,"rust_contract_app");
        let previous=sqlx::query_scalar::<_,Option<String>>("select nullif(current_setting('request.jwt.claim.sub',true),'')").fetch_one(&pool).await.unwrap();
        assert_eq!(previous,None);
        let claims=serde_json::json!({"sub":"10000000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal2"});
        let mut second=begin_authenticated(&pool,&claims).await.unwrap();
        let rows=sqlx::query_scalar::<_,String>("select private_note from rust_contract_auth.tenant_rows").fetch_all(&mut *second).await.unwrap();
        assert_eq!(rows,vec!["fixtureB"]);
        second.rollback().await.unwrap();
        pool.close().await;
        admin.close().await;
    }

}
