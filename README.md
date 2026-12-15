<div align="center">

<img src="docs/readme/banner.png" alt="Flicktail: your savings stay whole, only the interest gambles. Three phone screens: Savings, This week's card, Predictions." width="100%">

<h3>Play the long tail of Solana with house money, never your savings.</h3>

[![Download APK](https://img.shields.io/badge/Download-APK-3DDC84?style=for-the-badge&logo=android&logoColor=white)](https://github.com/berkedonmez26/house-money/releases/download/latest-build/house-money.apk)
[![Web app](https://img.shields.io/badge/Open-web%20app-FFBF21?style=for-the-badge&logo=googlechrome&logoColor=4C3303)](https://house-money-server.vercel.app)
[![Demo video](https://img.shields.io/badge/Watch-3--min%20demo-B53739?style=for-the-badge&logo=youtube&logoColor=white)](#demo)

[![Data by CoinGecko API](https://img.shields.io/badge/Data%20by-CoinGecko%20API-8DC63F?logo=coingecko&logoColor=white)](https://www.coingecko.com/en/api)
[![Solana mainnet](https://img.shields.io/badge/Solana-mainnet-9945FF?logo=solana&logoColor=white)](https://solana.com)
[![Mobile Wallet Adapter](https://img.shields.io/badge/Solana%20Mobile-MWA-083F35)](https://docs.solanamobile.com)
[![Jupiter](https://img.shields.io/badge/Jupiter-Lend%20%C2%B7%20Swap%20%C2%B7%20Prediction-105746)](https://jup.ag)
[![Expo SDK 58](https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo&logoColor=white)](https://expo.dev)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-DCE4DB)](LICENSE)

**[60-second judge tour](#judges-60-second-tour)** · **[How CoinGecko is used](#how-coingecko-api-is-used)** · **[How Solana Mobile is used](#how-solana-mobile-is-used)** · **[Run it](#run-it-yourself)**

</div>

---

Your USDC earns interest in Jupiter Lend. Once a week, **only the interest it earned** buys one small bet: a long-tail Solana token that passed eight CoinGecko safety checks, revealed like a scratch card, or a live Polymarket market through Jupiter. Your deposit is never spent.

> [!NOTE]
> **The one rule the whole app follows**
> ```
> house money = what your savings are worth now − what you put in
> ```
> Cards and bets may only spend house money. At about 3% a year, $1,000 of savings earns about **$0.60 a week**, and the app says so on the Math tab.

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/1-savings.jpg" width="190" alt="Savings: $1,523.56 in Jupiter Lend, $1,500 put in, $23.56 of house money"></td>
    <td align="center"><img src="docs/screenshots/2-card.jpg" width="190" alt="This week's card: 87 tokens checked, 9 passed; three revealed tokens with 8/8 checks"></td>
    <td align="center"><img src="docs/screenshots/3-buy.jpg" width="190" alt="LOOKSMAX checks: each of the eight checks with its real number"></td>
    <td align="center"><img src="docs/screenshots/5-predict.jpg" width="190" alt="Predictions: $23.56 of house money and live Polymarket markets with prices"></td>
  </tr>
  <tr>
    <td align="center"><b>Savings</b><br><sub>Jupiter Lend, never spent</sub></td>
    <td align="center"><b>Weekly Draw</b><br><sub>picked by your signature</sub></td>
    <td align="center"><b>8 CoinGecko checks</b><br><sub>real numbers per token</sub></td>
    <td align="center"><b>Predictions</b><br><sub>Polymarket via Jupiter</sub></td>
  </tr>
</table>

<sub>Screenshots from the web build at phone size, showing a public wallet read-only (`?watch=`), with a sample ledger that says $1,500 was put in.</sub>

## Why

People who trade small Solana tokens tend to do it with money they cannot afford to lose. Prize-linked savings research found that pairing safe savings with a small chance of a win raises saving and substitutes for gambling (Cole, Iverson & Tufano, *Management Science*, 2022). Flicktail applies that to the long tail: a bad pick costs interest you would not otherwise have had, never your savings.

## How it works

```mermaid
flowchart LR
    U(["USDC in your wallet"]) -->|"Add savings"| L[("Jupiter Lend savings<br/>never spent")]
    L -->|"interest builds up"| H{{"House money"}}
    CG["CoinGecko on-chain API<br/>trending pools and token safety"] --> S["8 checks on the server"]
    S -->|"tokens that pass all 8"| C["This week's card<br/>3 tokens picked by your signature"]
    H -->|"buy one: one approval"| C
    H -->|"5 USD minimum: two approvals"| P["Polymarket market<br/>via Jupiter Prediction"]
    C -->|"Lock in a winner"| L
    P -->|"Save winnings"| L
    L -->|"Withdraw"| U
```

| Tab | What happens |
| --- | --- |
| 🛡️ **Savings** | Add USDC or withdraw it, one approval each. Shows savings value, what you put in, the live Jupiter Lend rate, and house money. An optional **Advance** lets you play up to 26 weeks of future interest now; the app shows it is your own savings spent early and the date interest pays it back. |
| 🎟️ **Card** | Once a week your wallet signs a free message. The signature picks three tokens from today's CoinGecko scan, so nobody, including us, chooses them. Rub the gold tiles to reveal them (haptic ticks as you scratch), read each token's eight checks, and buy one with house money. |
| 📈 **Predict** | Live Polymarket markets placed on Solana through Jupiter's prediction API. House money fills up like a jar until the $5 minimum, then you pick a side. Your bets show live value; claim wins, sell early, and save winnings back into protected savings. |
| 👜 **Bag** | Tokens your cards bought, priced live by CoinGecko. Lock a winner back into savings (the proceeds become protected) or sell to USDC. |
| 🧮 **Math** | What your interest buys each week at today's rate, the eight checks, and the risks. |

## Judges: 60-second tour

Works with an **empty wallet**: Phantom, Solflare or Seed Vault on Seeker. Connecting and the free signature cost nothing.

| # | Do | You should see |
| --- | --- | --- |
| 1 | Install the [APK](https://github.com/berkedonmez26/house-money/releases/download/latest-build/house-money.apk) and open Flicktail | The welcome screen with **Connect wallet** |
| 2 | **Connect wallet**, approve in the wallet (Mobile Wallet Adapter) | Your address and house money in the header |
| 3 | **Card** tab | "N trending Solana tokens checked. M passed all eight checks." |
| 4 | **Sign to reveal my card**, approve the message (free, moves nothing) | Three gold tiles; rub them to reveal this week's tokens |
| 5 | Tap a token | Its eight checks with the real CoinGecko numbers |
| 6 | **Predict** tab, tap an option | Live Polymarket odds and the bet panel |

With about $21 USDC and 0.01 SOL you can go further: **Add savings** $20, turn on **Advance**, buy $0.25 of a token, see it in **Bag**, **Lock into savings**, **Withdraw**. Each step shows a Solscan link. A prediction bet needs $5 of house money: about $325 of savings with Advance on at today's rate. The full checklist is in [docs/phone-test.md](docs/phone-test.md).

No phone? The same app runs on the web at [house-money-server.vercel.app](https://house-money-server.vercel.app): connect a browser wallet, or add `?watch=<any address>` to see that wallet read-only.

## Demo

**3-minute demo video:** _link added at submission._ Script: [docs/video-script.md](docs/video-script.md).

## How CoinGecko API is used

CoinGecko data decides **which tokens can ever reach a card**. The key lives only on the price server ([server/](server/)), never in the APK, and every screen that shows CoinGecko data says "Data by CoinGecko API".

| Endpoint | Flicktail uses it for | Cache | Code |
| --- | --- | --- | --- |
| `GET /onchain/networks/solana/trending_pools` (3 pages) and `/onchain/networks/solana/pools?sort=h24_tx_count_desc` (2 pages) | The day's candidates: price, liquidity, 24h volume, FDV, pool age, traders | 10 min | [candidates.js](server/lib/candidates.js) |
| `GET /onchain/networks/solana/tokens/{address}/info` | Safety data: mint and freeze authority, honeypot flag, holders, top-10 share | 10 min | [candidates.js](server/lib/candidates.js) |
| `GET /onchain/simple/networks/solana/token_price/{addresses}` | Live prices and 24h change in the Bag | 1 min | [prices.js](server/api/prices.js) |

**The eight checks** (all must pass; thresholds in [server/lib/candidates.js](server/lib/candidates.js)):

| | Check | Threshold | Source |
| --- | --- | --- | --- |
| 1 | Enough liquidity to sell | ≥ $50,000 | CoinGecko pool |
| 2 | Pool older than a week | > 7 days | CoinGecko pool |
| 3 | Traded actively | ≥ $25,000 in 24h | CoinGecko pool |
| 4 | Nobody can mint more | mint authority renounced | CoinGecko token info |
| 5 | Nobody can freeze your tokens | freeze authority renounced | CoinGecko token info |
| 6 | Not flagged as a trap | no honeypot flag | CoinGecko token info |
| 7 | Not held by a few wallets | top 10 hold ≤ 35% | CoinGecko token info |
| 8 | You can get out | selling $5 loses < 3% | live Jupiter quote |

Majors, stablecoins, liquid-staking tokens and anything above $500M FDV are excluded, so cards stay in the long tail. A paid key uses `pro-api.coingecko.com`, a Demo key is detected automatically, and with no key the server falls back to the keyless public on-chain endpoints for local testing.

## How Solana Mobile is used

- **Scaffolded** with `npx solana-mobile@latest create` from the official `expo-web3js-minimal` template (Expo SDK 58, React Native 0.88, `@wallet-ui/react-native-web3js`).
- **Mobile Wallet Adapter** for everything the wallet does ([features/wallet/](features/wallet/)): connect, `signMessages` for the weekly card reveal, and `signAndSendTransactions` for every money action.
- **Built for the phone:** scratch tiles you rub with a finger and feel through haptics ([scratch-tile.tsx](features/card/scratch-tile.tsx)), bottom sheets, 48 dp touch targets.
- **Mainnet only**, because Jupiter Lend and the long-tail tokens exist only there.

Every money action is one ready-made Jupiter transaction, signed once:

| Action | Transaction | Code |
| --- | --- | --- |
| Add savings | USDC → jlUSDC (Jupiter Lend deposit token) | [jupiter.ts](lib/jupiter.ts) |
| Buy a card | jlUSDC → small token, house money only | [jupiter.ts](lib/jupiter.ts), [ledger.ts](lib/ledger.ts) |
| Lock in a winner | small token → jlUSDC | [jupiter.ts](lib/jupiter.ts) |
| Withdraw | jlUSDC → USDC | [jupiter.ts](lib/jupiter.ts) |
| Prediction bet | jlUSDC → USDC, then Jupiter's order transaction | [predict.ts](lib/predict.ts), [use-predict.ts](features/predict/use-predict.ts) |
| Save winnings | USDC or JupUSD → jlUSDC | [use-predict.ts](features/predict/use-predict.ts) |

## Built during Long Tail

Entry for the **Seeker Mobile Apps** track. Everything here was built during the hackathon: the first commit is from December 15, 2026, starting from the official Solana Mobile template. The house-money rule ([lib/ledger.ts](lib/ledger.ts)) and the signature-seeded card pick ([lib/card-pick.ts](lib/card-pick.ts)) are unit-tested (`npm test`), and [scripts/simulate.mjs](scripts/simulate.mjs) dry-runs the real transactions on mainnet without sending them.

## Run it yourself

<details>
<summary><b>App, price server, Android build, web build</b></summary>

Requirements: Node.js 22 and npm. For a local Android build: JDK 17 and the Android SDK, or let GitHub Actions build it.

```bash
git clone https://github.com/berkedonmez26/house-money
cd house-money
npm install
cp .env.example .env            # set EXPO_PUBLIC_SERVER_URL to your server
npm test                        # ledger and card-pick tests
```

**Price server** (keeps the CoinGecko key off the phone):

```bash
cd server
cp .env.example .env            # add COINGECKO_API_KEY (optional for local runs)
node dev.mjs                    # http://localhost:8787/api/health
```

Deploy on Vercel: import the repo, set **Root Directory** to `server`, add `COINGECKO_API_KEY`, deploy. Endpoints: `/api/health`, `/api/candidates`, `/api/prices?mints=…`, `/api/config`, `/api/predict`, `/api/rpc`.

**Android app:**

```bash
npx expo prebuild --platform android
cd android && ./gradlew assembleRelease
```

Or push to `main`: [.github/workflows/android.yml](.github/workflows/android.yml) builds the release APK and publishes it to the `latest-build` release. Set the repository variable `SERVER_URL` first.

**Web build** (served by the price server at `/`):

```bash
npm run web:build
```

**Dry-run the transactions on mainnet** (nothing is sent):

```bash
node scripts/simulate.mjs --find          # finds a public jlUSDC holder; simulates deposit, card and withdrawal
node scripts/simulate.mjs <address> <mint>
```

</details>

<details>
<summary><b>Project layout</b></summary>

```
app/                               screens entry (expo-router), header and tab bar
components/ui.tsx                  Flicktail design system: colours, type, cards, sheets
features/savings|card|bag|about/   the screens
features/predict/                  prediction bets: screen, hook, shared types
features/house/use-house.ts        state and the money actions
features/wallet/                   Mobile Wallet Adapter (Android) and injected wallet (web)
lib/ledger.ts                      the house-money rule, the advance, reconciliation
lib/card-pick.ts                   signature-seeded pick of three tokens
lib/jupiter.ts                     Jupiter Lend rate, balances, quotes, swap transactions
lib/predict.ts                     Jupiter prediction API: orders, positions, claim, sell
server/                            Vercel price server (the CoinGecko key lives here)
scripts/simulate.mjs               mainnet dry runs
```

</details>

## Risks

> [!WARNING]
> Small tokens can fall to zero: the checks reduce traps, they do not predict prices. Savings sit in Jupiter Lend, a smart contract that can fail like any contract. The advance spends your own savings early. The record of what you put in is kept on the phone. Prediction bets can lose the whole stake, cost about 4–6% in fees each way and run on a beta API; Jupiter refuses orders from countries it does not serve, and before betting you confirm you are 18+, that prediction bets are legal where you live and that you are not using a VPN. This is not financial advice.

## License

Apache-2.0, see [LICENSE](LICENSE).
