# 指令速查

[目錄](README.md) ｜ [名詞表](glossary.md)

本頁列出教材中用到的指令。全大寫的字（`HOST`、`PORT`、`ADDR`、`NAME`）要換成實際的值。標示 `sudo` 的指令需要系統管理員權限。

| 目的 | Linux | macOS | Windows | 教過的課 |
| --- | --- | --- | --- | --- |
| 位址與介面 | `ip addr` | `ifconfig` | `ipconfig /all` | 3 |
| MAC 位址 | `ip link` | `ifconfig en0` | `ipconfig /all` | 2 |
| 路由表 | `ip route`、`ip route get ADDR` | `netstat -rn`、`route get ADDR` | `route print` | 4 |
| DNS 設定 | `resolvectl dns` | `scutil --dns` | `ipconfig /all` | 3、7 |
| ARP、鄰居 | `ip neigh` | `arp -a` | `arp -a` | 3 |
| 名稱解析 | `dig`、`getent hosts NAME` | `dig` | `nslookup`、`Resolve-DnsName` | 7 |
| 測延遲 | `ping -c 4 HOST` | `ping -c 4 HOST` | `ping HOST` | 1、4 |
| 監聽中的 port | `ss -ltn` | `lsof -iTCP -sTCP:LISTEN -n -P` | `netstat -an` | 5 |
| 測試 TCP port | `nc -vz -w 3 HOST PORT` | `nc -vz -w 3 HOST PORT` | `Test-NetConnection HOST -Port PORT` | 5 |
| 路徑 | `traceroute`、`traceroute -T -p 443`、`mtr` | `traceroute` | `tracert` | 4 |
| 路徑 MTU | `ping -M do -s 1472 HOST` | `ping -D -s 1472 HOST` | `ping -f -l 1472 HOST` | 5 |
| 介面 MTU | `ip link` | `ifconfig` | `netsh interface ipv4 show subinterfaces` | 15 |
| 時鐘 | `timedatectl`、`chronyc tracking` | `sntp time.apple.com`（只查詢時間差） | `w32tm /query /status` | 7 |
| 防火牆 | `sudo ufw status`、`sudo nft list ruleset`、`sudo iptables -L -n` | 系統設定 → 網路 → 防火牆 | `Get-NetFirewallProfile`、`Get-NetFirewallRule` | 11 |
| 介面計數器 | `ip -s link` | `netstat -ib` | `Get-NetAdapterStatistics` | 15 |
| proxy 環境變數 | `env \| grep -i proxy` | `env \| grep -i proxy` | `Get-ChildItem Env: \| Where-Object Name -match proxy` | 10 |
| 抓包 | `sudo tcpdump` | `sudo tcpdump` | Wireshark | 16 |

## 跨平台

Windows 上的 `curl` 請輸入 `curl.exe`，`/dev/null` 換成 `NUL`。

| 指令 | 用途 | 教過的課 |
| --- | --- | --- |
| `curl -v URL` | 顯示完整的連線、TLS 和 HTTP 過程 | 8、9 |
| `curl -I URL` | 只看回應的 header | 9 |
| `curl -4 URL`、`curl -6 URL` | 強制使用 IPv4 或 IPv6 | 3 |
| `curl -w '...' URL` | 分段計時，見第 16 課 | 16 |
| `curl --resolve NAME:443:IP URL` | 把名稱暫時指定到某個位址，在切換 DNS 前測試 | 7 |
| `dig @SERVER NAME`、`dig +trace NAME` | 指定 DNS 伺服器查詢、從 root 走一遍 | 7 |
| `openssl s_client -connect HOST:443 -servername HOST -showcerts` | 看 server 送出的憑證鏈 | 8 |
| `docker exec -it CONTAINER sh` | 進入容器內測試 | 13 |
| `kubectl exec -it POD -n NAMESPACE -- sh` | 進入 pod 內測試 | 13 |
