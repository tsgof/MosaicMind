use reqwest::{redirect::Policy, Client};
use std::{
    net::{IpAddr, SocketAddr},
    time::Duration,
};

pub(super) fn public_address(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(ip) => {
            let [a, b, c, _] = ip.octets();
            !(a == 0
                || a == 10
                || a == 127
                || a >= 224
                || a == 100 && (64..=127).contains(&b)
                || a == 169 && b == 254
                || a == 172 && (16..=31).contains(&b)
                || a == 192 && (b == 168 || b == 0 && (c == 0 || c == 2) || b == 88 && c == 99)
                || a == 198 && (b == 18 || b == 19 || b == 51 && c == 100)
                || a == 203 && b == 0 && c == 113)
        }
        IpAddr::V6(ip) => {
            let [a, b, ..] = ip.segments();
            // Only global unicast; exclude special protocol, documentation and transition blocks.
            a & 0xe000 == 0x2000
                && !(a == 0x2001 && b <= 0x01ff
                    || a == 0x2001 && b == 0x0db8
                    || a == 0x2002
                    || a == 0x3fff)
        }
    }
}

// Resolve once and pin only the validated addresses; never hand URL credentials or proxy settings to this client.
pub(super) async fn public_https_client(host: &str) -> Result<Client, String> {
    let addresses: Vec<SocketAddr> = tokio::net::lookup_host((host, 443))
        .await
        .map_err(|_| "来源域名无法解析。")?
        .take(33)
        .collect();
    if addresses.is_empty()
        || addresses.len() > 32
        || addresses.iter().any(|addr| !public_address(addr.ip()))
    {
        return Err("来源未解析到受支持的公网地址，未发送请求。".into());
    }
    Client::builder()
        .user_agent(concat!("MosaicMind/", env!("CARGO_PKG_VERSION")))
        .no_proxy()
        .redirect(Policy::none())
        .https_only(true)
        .resolve_to_addrs(host, &addresses)
        .connect_timeout(Duration::from_secs(6))
        .build()
        .map_err(|_| "无法启动 HTTPS 下载。".into())
}
