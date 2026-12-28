//! Native PostgreSQL RPC contract inventory, generated from the checked-in
//! migration chain (not from caller input or a mutable remote schema).
use serde::Deserialize;
use serde_json::Value;
use std::{collections::BTreeSet, sync::OnceLock};

#[derive(Debug, Deserialize)]
pub struct Argument {
    pub name: String,
    #[serde(rename = "type")]
    pub sql_type: String,
    pub optional: bool,
}

#[derive(Debug, Deserialize)]
pub struct Contract {
    pub domain: String,
    pub name: String,
    pub roles: Vec<String>,
    pub args: Vec<Argument>,
    pub returns_set: bool,
    pub returns_record: bool,
    pub return_type: String,
    pub native_candidate: bool,
}

#[derive(Deserialize)]
struct Catalog {
    entries: Vec<Contract>,
}

static CATALOG: OnceLock<Catalog> = OnceLock::new();

pub fn contracts() -> &'static [Contract] {
    &CATALOG
        .get_or_init(|| {
            serde_json::from_str(include_str!("../contracts/rpc-catalog.json"))
                .expect("generated migration RPC catalog must be valid")
        })
        .entries
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Role {
    Authenticated,
    Anon,
}
impl Role {
    fn label(self) -> &'static str {
        match self {
            Self::Authenticated => "authenticated",
            Self::Anon => "anon",
        }
    }
}

#[derive(Debug, PartialEq, Eq)]
pub enum PlanError {
    NotFound,
    Forbidden,
    InvalidArguments,
    Unsupported,
    Ambiguous,
}

pub struct RpcPlan {
    pub sql: String,
    pub bind_input: bool,
    pub returns_void: bool,
}

fn identifier(name: &str) -> bool {
    let mut chars = name.chars();
    chars
        .next()
        .is_some_and(|c| c.is_ascii_lowercase() || c == '_')
        && chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_')
}

fn allowed_type(ty: &str) -> bool {
    matches!(
        ty,
        "uuid"
            | "text"
            | "character varying"
            | "character"
            | "integer"
            | "bigint"
            | "smallint"
            | "numeric"
            | "real"
            | "double precision"
            | "boolean"
            | "date"
            | "timestamp with time zone"
            | "timestamp without time zone"
            | "jsonb"
            | "json"
            | "bytea"
            | "uuid[]"
            | "text[]"
            | "integer[]"
            | "bigint[]"
            | "boolean[]"
            | "numeric[]"
            | "jsonb[]"
            | "character varying[]"
    )
}

fn quote(identifier: &str) -> String {
    format!("\"{identifier}\"")
}

fn build(entry: &Contract, args: &[&Argument]) -> Result<RpcPlan, PlanError> {
    // Revalidate every identifier/type from the trusted compile-time manifest.
    // The only raw strings in the SQL statement come from this manifest.
    if !identifier(&entry.name)
        || args
            .iter()
            .any(|a| !identifier(&a.name) || !allowed_type(&a.sql_type))
    {
        return Err(PlanError::Unsupported);
    }
    let cte = if args.is_empty() {
        String::new()
    } else {
        format!(
            "input as (select * from jsonb_to_record($1::text::jsonb) as v({}))",
            args.iter()
                .map(|a| format!("{} {}", quote(&a.name), a.sql_type))
                .collect::<Vec<_>>()
                .join(",")
        )
    };
    let call = format!(
        "public.{}({})",
        quote(&entry.name),
        args.iter()
            .map(|a| format!("{} => input.{}", quote(&a.name), quote(&a.name)))
            .collect::<Vec<_>>()
            .join(",")
    );
    let from = if args.is_empty() { "" } else { " from input" };
    let prefix = if cte.is_empty() {
        String::new()
    } else {
        format!("with {cte} ")
    };
    let returns_void = entry.return_type == "void";
    let sql = if returns_void {
        // MATERIALIZED guarantees the actual function is evaluated exactly once.
        format!(
            "with {}invoked as materialized (select {call}{from}) select 'null'::text from invoked",
            if cte.is_empty() {
                String::new()
            } else {
                format!("{cte}, ")
            }
        )
    } else if entry.returns_set {
        let lateral = if args.is_empty() {
            " from "
        } else {
            " from input cross join lateral "
        };
        let (alias, value) = if entry.returns_record {
            (" result", "to_jsonb(result)")
        } else {
            (" result(value)", "to_jsonb(result.value)")
        };
        format!(
            "{prefix}select coalesce(jsonb_agg({value}),'[]'::jsonb)::text{lateral}{call}{alias}"
        )
    } else {
        format!("{prefix}select coalesce(to_jsonb({call}),'null'::jsonb)::text{from}")
    };
    Ok(RpcPlan {
        sql,
        bind_input: !args.is_empty(),
        returns_void,
    })
}

pub fn plan(
    domain: Option<&str>,
    name: &str,
    role: Role,
    input: &Value,
) -> Result<RpcPlan, PlanError> {
    if !identifier(name) {
        return Err(PlanError::NotFound);
    }
    let Some(object) = input.as_object() else {
        return Err(PlanError::InvalidArguments);
    };
    let keys = object.keys().map(String::as_str).collect::<BTreeSet<_>>();
    let mut matched = contracts()
        .iter()
        .filter(|e| e.name == name && domain.is_none_or(|d| e.domain == d))
        .peekable();
    if matched.peek().is_none() {
        return Err(PlanError::NotFound);
    }
    let candidates = matched
        .filter(|e| e.native_candidate && e.roles.iter().any(|r| r == role.label()))
        .collect::<Vec<_>>();
    if candidates.is_empty() {
        return Err(PlanError::Forbidden);
    }
    let mut shapes = candidates.into_iter().filter(|e| {
        e.args
            .iter()
            .filter(|a| !a.optional)
            .all(|a| keys.contains(a.name.as_str()))
            && keys.iter().all(|key| e.args.iter().any(|a| a.name == *key))
    });
    let Some(entry) = shapes.next() else {
        return Err(PlanError::InvalidArguments);
    };
    if shapes.next().is_some() {
        return Err(PlanError::Ambiguous);
    }
    let included = entry
        .args
        .iter()
        .filter(|a| keys.contains(a.name.as_str()))
        .collect::<Vec<_>>();
    build(entry, &included)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn every_external_contract_full_and_default_shape_is_registered() {
        let mut public_count = 0;
        for contract in contracts() {
            if !contract.native_candidate {
                assert!(contract.roles.iter().all(|r| r == "service_role"));
                continue;
            }
            public_count += 1;
            let role = if contract.roles.iter().any(|r| r == "authenticated") {
                Role::Authenticated
            } else {
                Role::Anon
            };
            let full = Value::Object(
                contract
                    .args
                    .iter()
                    .map(|a| (a.name.clone(), Value::Null))
                    .collect(),
            );
            let required = Value::Object(
                contract
                    .args
                    .iter()
                    .filter(|a| !a.optional)
                    .map(|a| (a.name.clone(), Value::Null))
                    .collect(),
            );
            assert!(
                plan(Some(&contract.domain), &contract.name, role, &full).is_ok(),
                "{}",
                contract.name
            );
            assert!(
                plan(Some(&contract.domain), &contract.name, role, &required).is_ok(),
                "{}",
                contract.name
            );
        }
        assert!(public_count >= 223);
    }

    #[test]
    fn financial_scope_service_role_and_argument_injection_fail_closed() {
        let payment = json!({"p_shop":"test","p_loan":"test","p_amount":123,"p_ref":"x"});
        assert!(matches!(
            plan(None, "post_cash", Role::Anon, &payment),
            Err(PlanError::Forbidden)
        ));
        assert!(matches!(
            plan(None, "claim_push", Role::Authenticated, &json!({})),
            Err(PlanError::Forbidden)
        ));
        assert!(matches!(
            plan(None, "post_cash);drop_table", Role::Authenticated, &payment),
            Err(PlanError::NotFound)
        ));
        let p = plan(Some("payments"), "post_cash", Role::Authenticated, &payment).unwrap();
        assert!(p.sql.contains("$1::text::jsonb"));
        assert!(!p.sql.contains("123"));
        assert!(!p.sql.contains("test"));
        assert!(matches!(
            plan(
                None,
                "post_cash",
                Role::Authenticated,
                &json!({"p_shop":"x","intruder":"y"})
            ),
            Err(PlanError::InvalidArguments)
        ));
    }
}
