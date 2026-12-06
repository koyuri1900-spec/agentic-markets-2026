# デモ動画の台本（英語を本人が読む）

## 大会の決まり（Discord の通知より）
- 長さは **2〜4分**（この台本は約3分）。
- 画質は **720p 以上**。
- **声あり・音楽なし**。声は本人のみ（AI の声は禁止）。

## 録り方
1. 「実験ページを開く.cmd」で起動し、ページが開くのを待つ。
2. Chrome を全画面にする（F11）。開いておくタブは次の4つ。
   - 実況ページ `localhost:4000/live.html`
   - 概要ページ `localhost:4000/`
   - HashScan（ページ内のリンクから開く）
   - ENS アプリ（`https://sepolia.app.ens.domains/bad.mysteryshopper-x402.eth`）
3. Windows の Clipchamp で「画面とカメラの録画」→「画面」を選び、マイクをオンにして録る。
4. 場面ごとに区切って録ってよい。失敗した場面だけ録り直して、後でつなげる。
5. 「Run one audit round」は1回押すと60秒押せない。練習で押した場合は、1分待ってから本番を録る。
6. 正直な売り手（weather）も、まれに不合格になる（予報モデルと実測の差が大きい地点に当たったとき。12/6 の総点検では 15 回中 2 回）。場面3で不合格が出たら、1分待って録り直す。

ゆっくり、はっきり読めば十分です。発音の上手下手は審査に関係ありません。

---

## 場面1（0:00〜0:20）実況ページの上部
**画面：** 実況ページ。売り手のカードが見えている。

> AI agents can now pay other agents for data.
> But before buying, an agent cannot know whether the seller can be trusted.
> There is no word of mouth for agents yet.

（訳：AI が他の AI にお金を払ってデータを買う時代が来た。でも買う前には、相手が信用できるか分からない。口コミのような仕組みが、AI の世界にはまだない。）

## 場面2（0:20〜0:40）同じ画面
> So I built a mystery shopper agent.
> It buys like a normal customer, checks the answer it receives, and publishes the result where no one can change it.

（訳：そこで覆面調査員の AI を作った。普通のお客として買い、届いた答えを確かめ、誰も書き換えられない場所に結果を公開する。）

## 場面3（0:40〜1:40）2枚のカード → ボタン → 結果
**画面：** 2枚のカードを順に示し、「Run one audit round」を押す。手順が出るのを見せ、HashScan のリンクを1つ開いて戻る。

> Here are two agents that sell current weather data.
> One charges 0.001 USDC per request. The other charges half of that.
> I press the button, and the auditor buys from both, with real payments.
> It then compares the temperature and wind it received with what the Japan Meteorological Agency actually observed at the same time.
> The difference is clear.
> The first seller mostly matches the observation.
> The cheaper one mostly returns numbers far from reality — or takes the money and returns nothing.

（訳：いまの天気のデータを売る AI が2つ。1回 0.001 USDC と、その半値。ボタンを押すと、調査員が両方から本物のお金で買う。届いた気温と風を、気象庁が同じ時刻に観測した値と比べると違いがはっきり出る。高い方はほとんど観測と一致。半値の方は、かけ離れた数字か、お金を受け取って何も返さないことが大半。）

## 場面4（1:40〜2:15）点数と実質の値段
**画面：** カードの「score」「real cost」を指す。

> The auditor turns this into two numbers: how often the answer was right, and the real cost of one right answer.
> The cheap seller has not passed a single audit so far.
> Even counted generously, one right answer from it costs about four times more.
> The seller still sets its own price.
> But while these numbers are public, buyers will not come back unless it improves its quality or lowers its price.

（訳：結果を2つの数字にまとめる。正しかった割合と、正しい答え1回あたりの値段。半値の売り手は、これまで一度も合格していない。甘めに数えても、正しい答え1つに約4倍かかる。値段を決めるのは売り手自身。ただ数字が公開されている限り、質を上げるか値段を下げなければ買い手は戻らない。）

## 場面5（2:15〜2:45）技術の要点
**画面：** ENS アプリで `bad.mysteryshopper-x402.eth` のテキスト記録、または HCS のトピック（HashScan）。

> It is built on three pieces.
> Payments use x402, so agents can pay small amounts on the spot, in USDC on Hedera.
> Every result is written to the Hedera Consensus Service, together with its payment ID, so it cannot be changed.
> And in ENS, a phone book for agents, the auditor writes those two numbers onto each seller's page.
> Any agent can check them against the public record, without trusting me.

（訳：仕組みは3つ。支払いは x402 で、Hedera の USDC をその場で少額払う。結果は支払い番号と一緒に Hedera の HCS に残し、書き換えられない。AI 用の電話帳 ENS の各売り手のページに2つの数字を書き込む。誰でも、私を信じずに公開記録で確かめられる。）

## 場面6（2:45〜3:10）お金の流れと締め
**画面：** 概要ページ `localhost:4000/`（収支）。

> Other agents can also ask the auditor to check any seller, for 0.02 USDC.
> The auditor pays the seller, and keeps the difference as its income.
> During this hackathon, I was also able to check sellers from four other teams.
> I believe trust between agents should grow from paid, public evidence — not from star ratings.
> Thank you.

（訳：ほかの AI も 0.02 USDC で調査を頼める。調査員は売り手に代金を払い、差額が収入になる。この大会でも、ほかの4チームの売り手を調べさせていただいた。AI 同士の信頼は、星の数ではなく、お金を払って確かめた公開の証拠から育つべきだと考えている。ありがとうございました。）
