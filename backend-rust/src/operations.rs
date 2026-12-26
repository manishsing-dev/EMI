//! Native typed mutations matching the existing application's direct writes.
//! Financing, cash, reversal, device lifecycle, membership and other domain
//! state changes must use the named canonical RPCs, not generic table updates.
use crate::domain::{DomainError, NativeDomain};
use serde::Deserialize;
use serde_json::{Value, json};
use uuid::Uuid;

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CreateCustomer {
    pub name: String,
    pub phone: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct CreateInventoryDevice {
    pub model: String,
    pub serial: String,
    pub branch: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct OpenCase {
    pub loan: Uuid,
    pub reason: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ResolveCase {
    pub resolution: String,
}

pub enum Mutation {
    Customer(CreateCustomer),
    InventoryDevice(CreateInventoryDevice),
    OpenCase(OpenCase),
    ResolveCase(Uuid, ResolveCase),
}

impl Mutation {
    /// Defensive input size only; the canonical PostgreSQL checks remain
    /// authoritative for phone format, inventory uniqueness and permissions.
    pub fn valid(&self) -> bool {
        fn field(value: &str, max: usize) -> bool {
            !value.trim().is_empty() && value.len() <= max
        }
        match self {
            Self::Customer(data) => field(&data.name, 512) && field(&data.phone, 64),
            Self::InventoryDevice(data) => {
                field(&data.model, 512) && field(&data.serial, 256) && field(&data.branch, 512)
            }
            Self::OpenCase(data) => field(&data.reason, 4096),
            Self::ResolveCase(_, data) => field(&data.resolution, 4096),
        }
    }
}

impl NativeDomain {
    pub async fn mutate(
        &self,
        token: &str,
        shop: Uuid,
        action: Mutation,
    ) -> Result<Value, DomainError> {
        if !action.valid() {
            return Err(DomainError::Plan(
                crate::rpc_catalog::PlanError::InvalidArguments,
            ));
        }
        let mut tx = self.transaction(token).await?;
        // Fixed SQL; caller shop and all data are bound values. Existing column
        // grants, RLS, constraints, unique indexes and triggers are unchanged.
        let id=match action {
            Mutation::Customer(input)=>sqlx::query_scalar::<_,String>(
                "insert into public.customers(shop,name,phone) values($1::uuid,$2,$3) returning id::text")
                .bind(shop.to_string()).bind(input.name).bind(input.phone).fetch_one(&mut *tx).await?,
            Mutation::InventoryDevice(input)=>sqlx::query_scalar::<_,String>(
                "insert into public.devices(shop,model,serial,branch) values($1::uuid,$2,$3,$4) returning id::text")
                .bind(shop.to_string()).bind(input.model).bind(input.serial).bind(input.branch).fetch_one(&mut *tx).await?,
            Mutation::OpenCase(input)=>sqlx::query_scalar::<_,String>(
                "insert into public.cases(shop,loan,reason) values($1::uuid,$2::uuid,$3) returning id::text")
                .bind(shop.to_string()).bind(input.loan.to_string()).bind(input.reason).fetch_one(&mut *tx).await?,
            Mutation::ResolveCase(id,input)=>sqlx::query_scalar::<_,String>(
                "update public.cases set resolution=$3 where shop=$1::uuid and id=$2::uuid and resolution is null returning id::text")
                .bind(shop.to_string()).bind(id.to_string()).bind(input.resolution).fetch_one(&mut *tx).await?,
        };
        tx.commit().await?;
        Ok(json!({"id":id}))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn reject_empty_mutations_without_database_side_effects() {
        assert!(
            !Mutation::Customer(CreateCustomer {
                name: " ".into(),
                phone: "123".into()
            })
            .valid()
        );
        assert!(
            !Mutation::ResolveCase(
                Uuid::nil(),
                ResolveCase {
                    resolution: "".into()
                }
            )
            .valid()
        );
        assert!(
            Mutation::InventoryDevice(CreateInventoryDevice {
                model: "Fixture".into(),
                serial: "TEST-01".into(),
                branch: "Test".into()
            })
            .valid()
        );
    }
}
