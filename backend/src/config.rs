use serde::Deserialize;
use dotenvy::dotenv;

#[derive(Debug, Clone, Deserialize)]
pub struct Config {
    pub env: String,
    pub host: String,
    pub port: u16,
    pub database_url: String,
    pub jwt_secret: String,
    pub jwt_access_ttl_minutes: i64,
    pub jwt_refresh_ttl_days: i64,
    pub max_participants_default: i32,
    pub log_level: String,
    pub web_origin: Option<String>,
}

impl Config {
    pub fn from_env() -> Result<Self, Box<dyn std::error::Error>> {
        dotenv().ok();

        let web_origin = std::env::var("ECHO_WEB_ORIGIN").ok();
        if let Some(origin) = web_origin.as_deref() {
            let uri = origin.parse::<axum::http::Uri>()?;
            let authority = uri.authority().ok_or("ECHO_WEB_ORIGIN must have a hostname")?;
            if uri.scheme_str() != Some("https") || origin.contains('@')
                || origin.strip_prefix("https://") != Some(authority.as_str())
            {
                return Err("ECHO_WEB_ORIGIN must be an HTTPS origin without a trailing slash".into());
            }
        }

        Ok(Self {
            env: std::env::var("ECHO_ENV").unwrap_or_else(|_| "development".to_string()),
            host: std::env::var("ECHO_HOST").unwrap_or_else(|_| "0.0.0.0".to_string()),
            port: std::env::var("ECHO_PORT")
                .unwrap_or_else(|_| "3000".to_string())
                .parse()?,
            database_url: std::env::var("ECHO_DATABASE_URL")
                .unwrap_or_else(|_| "sqlite:./echo.db".to_string()),
            jwt_secret: std::env::var("ECHO_JWT_SECRET")
                .expect("ECHO_JWT_SECRET is required"),
            jwt_access_ttl_minutes: std::env::var("ECHO_JWT_ACCESS_TTL_MINUTES")
                .unwrap_or_else(|_| "15".to_string())
                .parse()?,
            jwt_refresh_ttl_days: std::env::var("ECHO_JWT_REFRESH_TTL_DAYS")
                .unwrap_or_else(|_| "7".to_string())
                .parse()?,
            max_participants_default: std::env::var("ECHO_MAX_PARTICIPANTS_DEFAULT")
                .unwrap_or_else(|_| "20".to_string())
                .parse()?,
            web_origin,
            log_level: std::env::var("ECHO_LOG_LEVEL").unwrap_or_else(|_| "info".to_string()),
        })
    }
}