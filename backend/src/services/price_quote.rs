use std::{sync::OnceLock, time::{Duration, Instant}};
use serde::Deserialize;
use tokio::sync::Mutex;

pub fn requested(prompt: Option<&str>) -> bool {
    let Ok(trigger) = std::env::var("ECHO_PRICE_TRIGGER") else { return false };
    !trigger.trim().is_empty() && prompt.is_some_and(|text| text.trim().eq_ignore_ascii_case(trigger.trim()))
}

pub fn badge_label() -> Option<String> {
    let label = std::env::var("ECHO_DISCOVERY_BADGE").ok()?;
    (!label.is_empty() && label.len() <= 20 && label.bytes().all(|b| b.is_ascii_graphic())).then_some(label)
}

#[derive(Deserialize)]
struct Quote { price: f64 }

#[derive(Deserialize)]
struct Ticker {
    id: String,
    last_updated: String,
    quotes: std::collections::HashMap<String, Quote>,
}

async fn fetch() -> Option<String> {
    static HTTP: OnceLock<reqwest::Client> = OnceLock::new();
    let asset = std::env::var("ECHO_PRICE_ASSET").ok()?;
    if asset.is_empty() || !asset.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-') { return None; }
    let ticker: Ticker = HTTP.get_or_init(reqwest::Client::new)
        .get(format!("https://api.coinpaprika.com/v1/tickers/{asset}"))
        .timeout(Duration::from_secs(3))
        .send().await.ok()?.error_for_status().ok()?.json().await.ok()?;
    if ticker.id != asset { return None; }
    let price = ticker.quotes.get("USD")?.price;
    if !price.is_finite() || price <= 0.0 { return None; }
    let name = std::env::var("ECHO_PRICE_LABEL").unwrap_or(asset);
    let updated = chrono::DateTime::parse_from_rfc3339(&ticker.last_updated).ok()?.with_timezone(&chrono::Utc);
    Some(format!("{name}: ${price:.6} USD · CoinPaprika, {}", updated.format("%d.%m.%Y %H:%M UTC")))
}

pub async fn reply() -> String {
    static CACHE: Mutex<Option<(Instant, String)>> = Mutex::const_new(None);
    let mut cached = CACHE.lock().await;
    if let Some((expires, text)) = &*cached {
        if *expires > Instant::now() { return text.clone(); }
    }
    let quote = fetch().await;
    let ttl = if quote.is_some() { 60 } else { 15 };
    let reply = quote.unwrap_or_else(|| "Котировка временно недоступна.".to_owned());
    *cached = Some((Instant::now() + Duration::from_secs(ttl), reply.clone()));
    reply
}
