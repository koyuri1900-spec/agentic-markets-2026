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

## 場面1（0:00〜0:25）実況ページの上部
**画面：** 実況ページ。売り手のカード（自作2つ＋他チーム2つ）が見えている。

> AI agents can now buy data from other agents with x402.
> But before paying, an agent cannot know if the seller is honest.
> I built a mystery shopper: an agent that actually buys, checks the answer, and publishes the result on Hedera.

（訳：AI は x402 で他の AI からデータを買える。でも払う前に、売り手が正直かは分からない。そこで、実際に買い、答えを確かめ、結果を Hedera に公開する覆面調査員を作った。）

## 場面2（0:25〜0:50）売り手のカードを指す
**画面：** マウスで2枚のカードを順に示す。

> Here are two weather sellers. Both were found in ENS, under mysteryshopper-x402.eth.
> The first one is honest. The second one is cheaper — half the price.
> Which one should an agent buy from?

（訳：天気の売り手が2つ。どちらも ENS の名前から見つけた。1つ目は正直、2つ目は半額で安い。AI はどちらから買うべきか。）

## 場面3（0:50〜1:50）ボタンを押して1回調べる
**画面：** 「Run one audit round」を押す。カードの中に手順が順に出るのを見せる。

> I press "Run one audit round".
> The auditor pays each seller with USDC on Hedera, through x402. Here is the real payment on HashScan.
> It asks about a random place in Japan every time, so the seller cannot tell it from a normal customer.
> Then it compares the answer with the official observation from the Japan Meteorological Agency.
> The honest seller matches. The cheap seller returned wrong numbers — or nothing at all.
> Every audit is written to a Hedera Consensus Service topic, together with the payment ID. Anyone can check it.

（訳：ボタンを押す。調査員は x402 で各売り手に Hedera の USDC を払う。これが HashScan 上の本物の支払い。毎回ランダムな場所を尋ねるので、売り手には普通のお客と見分けがつかない。次に、答えを気象庁の公式観測と比べる。正直な売り手は一致。安い売り手はでたらめな数字か、何も返さない。すべての調査は支払い番号つきで HCS に記録され、誰でも確かめられる。）

## 場面4（1:50〜2:25）点数と実質の値段
**画面：** カードの「score」「list price」「real cost」を指す。

> The score is computed only from these public records. No AI decides it.
> Look at the real cost of one good answer.
> The cheap seller lists at half the price, but one good answer really costs about four times more.
> Cheap is expensive.

（訳：点数は公開記録だけから計算し、AI は判定しない。正しい答え1回あたりの実質の値段を見てほしい。安い売り手は定価が半額でも、実際は約4倍高い。安物は高くつく。）

## 場面5（2:25〜2:50）ENS の判定
**画面：** ENS アプリで `bad.mysteryshopper-x402.eth` のテキスト記録を見せる（agentmarket.verdict = overpriced）。ENS アプリで表示できない場合は、実況ページのカードの「ENS verdict: overpriced」を指せばよい。

> Nobody is banned. The auditor writes a cost verdict into each seller's entry in its ENS directory: fair, or overpriced.
> Any agent that resolves this name can compare the real cost, without trusting me. A bad seller simply loses its buyers.

（訳：誰も追放はしない。調査員は ENS の名簿にある各売り手の記録に「適正」か「割高」かの判定を書く。この名前を引いた AI は誰でも、私を信用せずに実質の値段を比べられる。悪い売り手は、ただ客を失っていく。）

## 場面6（2:50〜3:15）お金の流れと締め
**画面：** 概要ページ `localhost:4000/`（収支と、買い方のコード例）。

> Other agents can order an audit of any x402 seller for 0.02 USDC. The auditor buys from that seller, grades it, and returns an on-chain certificate. It takes a job, pays another agent for part of it, and keeps the margin.
> Weather is just the test bench. Today, three other teams' sellers were audited this way — a search API, an identity checker, and an AI inference service that was asked a question with a known answer. Every audit is real revenue for them.
> Trust between agents should come from paid, public evidence — not from ratings.
> Thank you.

（訳：他の AI は、どの x402 の売り手についても 0.02 USDC で検査を注文できる。調査員はその売り手から買って採点し、台帳上の証明書を返す。仕事を受け、一部を他の AI に払い、差額を得る。天気は試験台にすぎない。今日、他の3チームの売り手（検索、身元の点検、AI の推論。推論には答えの分かっている質問をした）を同じ方法で調べた。その支払いは彼らの本物の収入になる。AI 同士の信頼は、評価の星ではなく、お金を払った公開の証拠から生まれるべきだ。ありがとうございました。）
