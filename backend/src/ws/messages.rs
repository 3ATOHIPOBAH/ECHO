use serde::{Serialize, Deserialize};
use crate::models::ws_message::WsSignal;

#[derive(Debug, Serialize, Deserialize)]
pub struct WsMessage {
    pub r#type: String,
    pub data: Option<serde_json::Value>,
}

impl From<WsSignal> for WsMessage {
    fn from(signal: WsSignal) -> Self {
        let json = serde_json::to_value(&signal).unwrap_or_default();
        let r#type = json.get("type").and_then(|v| v.as_str()).unwrap_or("unknown").to_string();
        let data = json.get("data").cloned();
        Self { r#type, data }
    }
}