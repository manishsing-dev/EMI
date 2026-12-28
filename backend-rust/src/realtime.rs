use crate::http::{AppState, credentials_allowed, error, origin_allowed, upstream_target};
use axum::{
    extract::{
        OriginalUri, State,
        ws::{Message, WebSocket, WebSocketUpgrade},
    },
    http::{HeaderMap, StatusCode, header},
    response::Response,
};
use futures_util::{SinkExt, StreamExt};
use std::time::Duration;
use tokio::sync::OwnedSemaphorePermit;
use tokio_tungstenite::{
    MaybeTlsStream, WebSocketStream, connect_async_with_config,
    tungstenite::{
        Message as UpstreamMessage, client::IntoClientRequest, protocol::WebSocketConfig,
    },
};

type Upstream = WebSocketStream<MaybeTlsStream<tokio::net::TcpStream>>;
const MAX_MESSAGE: usize = 1024 * 1024;

pub async fn websocket(
    State(state): State<AppState>,
    OriginalUri(uri): OriginalUri,
    headers: HeaderMap,
    ws: WebSocketUpgrade,
) -> Response {
    if !origin_allowed(&state, &headers) {
        return error(StatusCode::FORBIDDEN, "origin_not_allowed");
    }
    if !credentials_allowed(&headers) {
        return error(StatusCode::BAD_REQUEST, "invalid_client_credentials");
    }
    let Some(mut target) = upstream_target(&state.upstream, &uri) else {
        return error(StatusCode::NOT_FOUND, "route_not_found");
    };
    if target
        .query_pairs()
        .any(|(key, value)| key == "apikey" && value.to_ascii_lowercase().contains("sb_secret_"))
    {
        return error(StatusCode::BAD_REQUEST, "invalid_client_credentials");
    }
    let scheme = if target.scheme() == "https" {
        "wss"
    } else {
        "ws"
    };
    if target.set_scheme(scheme).is_err() {
        return error(StatusCode::BAD_GATEWAY, "upstream_unavailable");
    }
    let permit = match state.websocket_slots.clone().try_acquire_owned() {
        Ok(permit) => permit,
        Err(_) => return error(StatusCode::SERVICE_UNAVAILABLE, "capacity_busy"),
    };
    let Ok(mut request) = target.as_str().into_client_request() else {
        return error(StatusCode::BAD_GATEWAY, "upstream_unavailable");
    };
    for key in [
        "authorization",
        "apikey",
        "origin",
        "x-client-info",
        "sec-websocket-protocol",
    ] {
        if let Some(value) = headers.get(key) {
            request.headers_mut().insert(key, value.clone());
        }
    }
    let mut limits = WebSocketConfig::default();
    limits.max_message_size = Some(MAX_MESSAGE);
    limits.max_frame_size = Some(MAX_MESSAGE);
    let connection = tokio::time::timeout(
        Duration::from_secs(8),
        connect_async_with_config(request, Some(limits), false),
    )
    .await;
    let Ok(Ok((upstream, response))) = connection else {
        return error(StatusCode::BAD_GATEWAY, "realtime_upstream_unavailable");
    };
    let mut upgrade = ws.max_message_size(MAX_MESSAGE).max_frame_size(MAX_MESSAGE);
    if let Some(selected) = response
        .headers()
        .get(header::SEC_WEBSOCKET_PROTOCOL)
        .and_then(|v| v.to_str().ok())
    {
        upgrade = upgrade.protocols([selected.to_owned()]);
    }
    upgrade.on_upgrade(move |socket| tunnel(socket, upstream, permit))
}

async fn tunnel(socket: WebSocket, upstream: Upstream, _permit: OwnedSemaphorePermit) {
    let (mut to_device, mut from_device) = socket.split();
    let (mut to_provider, mut from_provider) = upstream.split();
    loop {
        tokio::select! {
            next=from_device.next() => {
                let Some(Ok(message))=next else { break };
                let mapped=match message {
                    Message::Text(t)=>UpstreamMessage::Text(t.to_string().into()),
                    Message::Binary(b)=>UpstreamMessage::Binary(b),
                    Message::Ping(b)=>UpstreamMessage::Ping(b),
                    Message::Pong(b)=>UpstreamMessage::Pong(b),
                    Message::Close(_)=>{ let _=to_provider.send(UpstreamMessage::Close(None)).await; break; }
                };
                if to_provider.send(mapped).await.is_err() { break; }
            }
            next=from_provider.next() => {
                let Some(Ok(message))=next else { break };
                let mapped=match message {
                    UpstreamMessage::Text(t)=>Message::Text(t.to_string().into()),
                    UpstreamMessage::Binary(b)=>Message::Binary(b),
                    UpstreamMessage::Ping(b)=>Message::Ping(b),
                    UpstreamMessage::Pong(b)=>Message::Pong(b),
                    UpstreamMessage::Close(_)=>{ let _=to_device.send(Message::Close(None)).await; break; }
                    UpstreamMessage::Frame(_)=>continue,
                };
                if to_device.send(mapped).await.is_err() { break; }
            }
            _=tokio::time::sleep(Duration::from_secs(120))=>break,
        }
    }
}
