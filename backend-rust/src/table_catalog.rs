//! Structured native reads of actual client-visible PostgreSQL relations.
//! The allowlist preserves column-level SELECT grants, RLS, bounded pagination
//! and parameter binding. No arbitrary SQL, relationship expressions or raw
//! table mutations are exposed.
use crate::rpc_catalog::PlanError;
use serde::Deserialize;
use serde_json::{Map, Value};
use std::{collections::BTreeSet, sync::OnceLock};

#[derive(Deserialize)]
pub struct Column {
    pub name: String,
    #[serde(rename = "type")]
    pub sql_type: String,
    pub read: bool,
}

#[derive(Deserialize)]
pub struct Table {
    pub name: String,
    pub rls: bool,
    pub columns: Vec<Column>,
    pub primary_key: Vec<String>,
}

#[derive(Deserialize)]
struct Catalog {
    tables: Vec<Table>,
}
static TABLES: OnceLock<Catalog> = OnceLock::new();

pub fn tables() -> &'static [Table] {
    &TABLES
        .get_or_init(|| {
            serde_json::from_str(include_str!("../contracts/table-catalog.json"))
                .expect("generated migration table catalog must be valid")
        })
        .tables
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct QueryRequest {
    pub columns: Vec<String>,
    #[serde(default)]
    pub filters: Vec<Filter>,
    #[serde(default)]
    pub order: Vec<Sort>,
    #[serde(default = "page_size")]
    pub limit: u32,
    #[serde(default)]
    pub offset: u32,
}

fn page_size() -> u32 {
    50
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Filter {
    pub column: String,
    pub op: Operator,
    pub value: Option<Value>,
}
#[derive(Deserialize, Copy, Clone)]
#[serde(rename_all = "snake_case")]
pub enum Operator {
    Eq,
    Ne,
    Gt,
    Gte,
    Lt,
    Lte,
    In,
    IsNull,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Sort {
    pub column: String,
    pub desc: bool,
}

pub struct TablePlan {
    pub sql: String,
    pub filter_values: Value,
    pub limit: i64,
    pub offset: i64,
}

fn identifier(name: &str) -> bool {
    let mut chars = name.chars();
    chars
        .next()
        .is_some_and(|c| c.is_ascii_lowercase() || c == '_')
        && chars.all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_')
}
fn quote(name: &str) -> String {
    format!("\"{name}\"")
}
fn filter_type(ty: &str) -> bool {
    matches!(
        ty,
        "uuid"
            | "text"
            | "character varying"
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
    )
}
fn scalar(value: &Value) -> bool {
    value.is_number() || value.is_string() || value.is_boolean()
}

pub fn plan(name: &str, request: &QueryRequest) -> Result<TablePlan, PlanError> {
    if !identifier(name) {
        return Err(PlanError::NotFound);
    }
    let table = tables()
        .iter()
        .find(|t| t.name == name)
        .ok_or(PlanError::NotFound)?;
    if !table.rls {
        return Err(PlanError::Forbidden);
    }
    if request.columns.is_empty()
        || request.columns.len() > 50
        || request.filters.len() > 12
        || request.order.len() > 8
        || !(1..=200).contains(&request.limit)
        || request.offset > 10000
    {
        return Err(PlanError::InvalidArguments);
    }
    let column = |name: &str| {
        table
            .columns
            .iter()
            .find(|c| c.name == name && c.read && identifier(&c.name))
            .ok_or(PlanError::Forbidden)
    };
    let mut seen = BTreeSet::new();
    let mut projections = Vec::new();
    for name in &request.columns {
        let column = column(name)?;
        if !seen.insert(name.as_str()) {
            return Err(PlanError::InvalidArguments);
        }
        projections.push(format!("t.{}", quote(&column.name)));
    }
    let mut conditions = Vec::new();
    let mut definitions = Vec::new();
    let mut filter_values = Map::new();
    for (i, filter) in request.filters.iter().enumerate() {
        let col = column(&filter.column)?;
        let left = format!("t.{}", quote(&col.name));
        if matches!(filter.op, Operator::IsNull) {
            let is_null = filter
                .value
                .as_ref()
                .map_or(Some(true), Value::as_bool)
                .ok_or(PlanError::InvalidArguments)?;
            conditions.push(format!(
                "{left} is {}null",
                if is_null { "" } else { "not " }
            ));
            continue;
        }
        if !filter_type(&col.sql_type) {
            return Err(PlanError::Unsupported);
        }
        let value = filter.value.as_ref().ok_or(PlanError::InvalidArguments)?;
        let param = format!("f{i}");
        let (operator, ty) = match filter.op {
            Operator::In => {
                let values = value.as_array().ok_or(PlanError::InvalidArguments)?;
                if values.is_empty() || values.len() > 100 || !values.iter().all(scalar) {
                    return Err(PlanError::InvalidArguments);
                }
                ("= any", format!("{}[]", col.sql_type))
            }
            _ => {
                if !scalar(value) {
                    return Err(PlanError::InvalidArguments);
                }
                let operator = match filter.op {
                    Operator::Eq => "=",
                    Operator::Ne => "<>",
                    Operator::Gt => ">",
                    Operator::Gte => ">=",
                    Operator::Lt => "<",
                    Operator::Lte => "<=",
                    _ => return Err(PlanError::InvalidArguments),
                };
                (operator, col.sql_type.clone())
            }
        };
        definitions.push(format!("{} {ty}", quote(&param)));
        filter_values.insert(param.clone(), value.clone());
        let right = format!("f.{}", quote(&param));
        conditions.push(if matches!(filter.op, Operator::In) {
            format!("{left} {operator} ({right})")
        } else {
            format!("{left} {operator} {right}")
        });
    }
    let mut ordering = Vec::new();
    let mut order_seen = BTreeSet::new();
    for sort in &request.order {
        let col = column(&sort.column)?;
        if !order_seen.insert(sort.column.as_str()) {
            return Err(PlanError::InvalidArguments);
        }
        ordering.push(format!(
            "t.{} {}",
            quote(&col.name),
            if sort.desc { "desc" } else { "asc" }
        ));
    }
    // Stable pagination even for clients that omit sorting.
    for primary in &table.primary_key {
        let col = column(primary)?;
        if order_seen.insert(primary.as_str()) {
            ordering.push(format!("t.{} asc", quote(&col.name)));
        }
    }
    if ordering.is_empty() {
        return Err(PlanError::Unsupported);
    }
    let filter_cte = if definitions.is_empty() {
        "select $1::text::jsonb as unused".into()
    } else {
        format!(
            "select * from jsonb_to_record($1::text::jsonb) as v({})",
            definitions.join(",")
        )
    };
    let condition = if conditions.is_empty() {
        String::new()
    } else {
        format!(" where {}", conditions.join(" and "))
    };
    let sql = format!(
        "with filters as ({filter_cte}), result as materialized (select {} from public.{} t cross join filters f{condition} order by {} limit $2 offset $3) select coalesce(jsonb_agg(to_jsonb(result)),'[]'::jsonb)::text from result",
        projections.join(","),
        quote(&table.name),
        ordering.join(",")
    );
    Ok(TablePlan {
        sql,
        filter_values: Value::Object(filter_values),
        limit: i64::from(request.limit),
        offset: i64::from(request.offset),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn private_columns_and_injection_denied() {
        let query: QueryRequest = serde_json::from_value(json!({"columns":["phone"]})).unwrap();
        assert!(matches!(
            plan("customers", &query),
            Err(PlanError::Forbidden)
        ));
        let query: QueryRequest = serde_json::from_value(
            json!({"columns":["id"],"filters":[{"column":"phone","op":"eq","value":"secret"}]}),
        )
        .unwrap();
        assert!(matches!(
            plan("customers", &query),
            Err(PlanError::Forbidden)
        ));
        assert!(matches!(
            plan("customers;drop", &query),
            Err(PlanError::NotFound)
        ));
    }
    #[test]
    fn every_table_has_authenticated_projection_and_bounded_pagination() {
        for table in tables() {
            let read = table
                .columns
                .iter()
                .filter(|c| c.read)
                .take(5)
                .map(|c| c.name.clone())
                .collect::<Vec<_>>();
            let query: QueryRequest = serde_json::from_value(json!({"columns":read})).unwrap();
            let p = plan(&table.name, &query).unwrap();
            assert!(p.sql.contains("limit $2 offset $3"));
            assert!(table.rls);
        }
        let query: QueryRequest =
            serde_json::from_value(json!({"columns":["id"],"limit":1000})).unwrap();
        assert!(matches!(
            plan("customers", &query),
            Err(PlanError::InvalidArguments)
        ));
    }
    #[test]
    fn binds_filter_values_instead_of_sql() {
        let query:QueryRequest=serde_json::from_value(json!({"columns":["id","name"],"filters":[{"column":"name","op":"eq","value":"x';drop table customers;--"}]})).unwrap();
        let p = plan("customers", &query).unwrap();
        assert!(!p.sql.contains("drop table"));
        assert_eq!(p.filter_values["f0"], "x';drop table customers;--");
    }
}
