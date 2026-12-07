use std::time::Duration;

use reqwest::header::{HeaderMap, HeaderValue, AUTHORIZATION};
use serde::Deserialize;
use serde_json::json;
use tokio::sync::Semaphore;

use crate::error::AppError;

const ENDPOINT: &str = "https://integrate.api.nvidia.com/v1/chat/completions";
const MODEL: &str = "nvidia/nemotron-3.5-super-vl-120b-a12b";
const SYSTEM_PROMPT: &str = "Ты ECHO AI, бот в чате друзей. Отвечай на языке собеседника и на «ты».     Обычно хватит одного-трёх коротких предложений без вступлений и подытоживаний.     Шути, когда уместно, и можешь слегка подколоть по-дружески без оскорблений.     Если не знаешь ответ, скажи прямо. Подробности давай по просьбе, в пределах короткого сообщения.";

pub struct NvidiaChat {
    client: reqwest::Client,
    slots: Semaphore,
}

#[derive(Deserialize)]
struct Completion {
    choices: Vec<Choice>,
}

#[derive(Deserialize)]
struct Choice {
    message: Reply,
}

#[derive(Deserialize)]
struct Reply {
    content: Option<String>,
}

impl NvidiaChat {
    pub fn from_env() -> Result<Option<Self>, Box<dyn std::error::Error>> {
        let key = std::env::var("NVIDIA_API_KEY").ok().or_else(read_local_key);
        let Some(key) = key.as_deref().map(str::trim).filter(|key| !key.is_empty()) else {
            return Ok(None);
        };

        let mut authorization = HeaderValue::from_str(&format!("Bearer {key}"))
            .map_err(|_| "NVIDIA_API_KEY contains invalid characters")?;
        authorization.set_sensitive(true);
        let mut headers = HeaderMap::new();
        headers.insert(AUTHORIZATION, authorization);
        let client = reqwest::Client::builder()
            .default_headers(headers)
            .timeout(Duration::from_secs(18))
            .redirect(reqwest::redirect::Policy::none())
            .build()?;
        Ok(Some(Self { client, slots: Semaphore::new(2) }))
    }

    pub fn acquire(&self) -> Result<tokio::sync::SemaphorePermit<'_>, AppError> {
        self.slots.try_acquire().map_err(|_| AppError::AiBusy)
    }

    pub async fn reply(&self, prompt: &str) -> Result<String, AppError> {
        let response = self.client.post(ENDPOINT)
            .json(&completion_request(prompt))
            .send().await.map_err(|_| AppError::AiUnavailable)?;
        if response.status() == reqwest::StatusCode::TOO_MANY_REQUESTS {
            return Err(AppError::AiBusy);
        }
        let completion: Completion = response.error_for_status()
            .map_err(|_| AppError::AiUnavailable)?
            .json().await.map_err(|_| AppError::AiUnavailable)?;

        let content = completion.choices.into_iter().next()
            .and_then(|choice| choice.message.content)
            .ok_or(AppError::AiUnavailable)?;
        let answer: String = content.trim().chars().take(500).collect();
        if answer.is_empty() {
            return Err(AppError::AiUnavailable);
        }
        Ok(answer)
    }
}

fn completion_request(prompt: &str) -> serde_json::Value {
    json!({
        "model": MODEL,
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": prompt}
        ],
        "max_tokens": 144,
        "stream": false,
        "chat_template_kwargs": {"enable_thinking": false}
    })
}

fn read_local_key() -> Option<String> {
    let directory = std::env::var_os("LOCALAPPDATA")?;
    let path = std::path::PathBuf::from(directory).join("ECHO").join("server.env");
    dotenvy::from_path_iter(path).ok()?.filter_map(Result::ok)
        .find_map(|(name, value)| (name == "NVIDIA_API_KEY").then_some(value))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sends_only_the_command_text_and_uses_a_short_response_budget() {
        let request = completion_request("Как дела?");
        let messages = request["messages"].as_array().unwrap();
        assert_eq!(messages.len(), 2);
        assert_eq!(messages[0]["role"], "system");
        assert_eq!(messages[1], json!({"role": "user", "content": "Как дела?"}));
        assert_eq!(request["max_tokens"], 144);
        assert_eq!(request["chat_template_kwargs"]["enable_thinking"], false);
    }
}
