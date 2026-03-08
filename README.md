# leader-activity-watcher

一个独立的最小项目，用来监听并打印指定 leader 地址在 Polymarket 上的最新成交 activity。

## 安装

```bash
npm install
```

## 运行

```bash
npm run dev -- 0xYourLeaderAddress
```

可选地传第二个参数控制轮询间隔，单位毫秒：

```bash
npm run dev -- 0xYourLeaderAddress 2000
```

## 输出

脚本会以表格形式输出：

- `ET Time`
- `Side`
- `Outcome`
- `Size`
- `Price`
- `Market`

时间统一显示为 `America/New_York` 的 ET 时间。
