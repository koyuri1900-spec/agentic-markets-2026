# 調査メモ：Agentic Markets（2026/12/1 時点）

ETHGlobal と Devpost の公式ページは、ボット確認で直接読めなかった。以下は、検索結果の抜粋と過去大会の情報から作成している。**「未確認」と書いた項目は、応募ページで確認すること。**

## 大会の概要
| 項目 | 内容 |
|---|---|
| 主催 | ETHGlobal |
| 期間 | 2026/12/3〜12/10、オンライン参加 |
| 賞金総額 | $50,000 以上 |
| テーマ（主催者の告知の言葉） | 自分で稼いだお金で動くエージェント、オンチェーンで取引するエージェント、エージェントが運営する市場、エージェント同士がやり取りする基盤 |
| スポンサー賞（判明分） | Hedera $15,000、Uniswap Foundation $5,000、ENS $5,000（詳細は未発表）。残り約 $25,000 の内訳は不明 |
| ファイナリスト賞（上位10チーム） | 1人チームは 250 USDC。2人チームは1人 250 USDC ずつ。3〜5人チームは1人 1,000 USDC ずつ |
| 応募 | 12/3 締切。返金されるデポジット 0.005 ETH という情報あり（出典はブログ1件、未確認） |

## 提出ルール（ETHGlobal の他の大会の例。今回も同じ可能性が高い）
- デモ動画は2〜4分。この範囲を外れると自動で弾かれる。720p 以上、早送りは禁止。
- GitHub リポジトリが必須。新しく書いた部分と、既存のものを使った部分を分けて書く。
- スポンサー賞は最大3つまで選べる。スポンサーごとに、オンラインで審査される。

## 大会の目的（解釈）
エージェントを「人間の道具」から「市場に参加する経済主体」にすること。エージェントが自分で稼ぎ、支払い、取引し、市場を運営する。ブロックチェーンは、誰にも書き換えられない帳簿と決済の手段として使う。

## スポンサーの関心（過去大会の条件から推測。今回の条件は未確認）
- **Hedera**
  - NY 2026：Hedera Agent Kit、OpenClaw の Agent Commerce Protocol、または x402 を使い、サービスを探し、条件を交渉し、決済するエージェントを作る。テストネット上での実演、JS/Python SDK の利用、予約実行機能（Schedule Service）の利用が条件。
  - ETHOnline 2026：Blocky402 facilitator 経由で、x402 で課金するサービスを実際に動かす。ERC-8004 か HCS-14 での身元は加点。
  - Mumbai：Hedera 独自の機能を2つ以上使い、Solidity のコントラクトは使わない。
  - 賞の説明の例に「エージェントが他のエージェントに仕事の一部を発注し、それぞれに x402 で支払う市場」があった。仲介型の設計と合っている。
- **ENS**：後付けではなく、ENS がないと成り立たない使い方を求めている（Buenos Aires の条件より）。
- **Uniswap**：過去の条件は、開発者フィードバックフォームの提出のみ。Hedera とはチェーンが違うため、今回は対象外にした。

## 競合の傾向（過去大会の受賞作・出展作）
| 分類 | 量 | 例 |
|---|---|---|
| 課金の入口（x402 の料金所） | 最多 | Covenant、Turnstile、Stableburn x402、Scraperkast |
| エージェントの安全対策 | 多い | ENShell（Cannes のファイナリスト）、Immunity（NY のファイナリスト）、AEGIS、npmguard |
| 信頼・評判（ERC-8004） | 中 | Erster、Liminal x402、AgentZone |
| データ市場 | 中 | Agentic-Ocean、Data Context Market |
| 予測市場・取引 | 中 | Moltbet |
| **仲介・集約（集めて選び、分配する）** | **少ない** | Paradigm、RequestTap |

**重要な事実：** 「どこに何があるか」の目録は、Coinbase の **x402 Bazaar** がすでに提供している（開発初期）。差をつけられるのは、その上の層になる。
- 複数の提供元の答えを統合し、取捨選択すること
- 実績から品質を評価すること
- 提供元へ収益を分配すること
- 分野を絞ること

## 設計の決定と理由（ユーザーとの議論から）
- **「すべてを集約する中央のデータベース」は採らない。** 理由は4つ。
  - 情報の鮮度を保てない。
  - 提供元がデータを渡す動機がない。
  - 他人のデータを再配布する権利の問題がある。
  - 全部を集約する勝負では、大手に勝てない。
- **代わりに「索引・品質の評価・仲介・決済」だけを持つ仲介役にする。** データ本体は提供元に置いたままにする。
- 課金は、1回ごとの少額課金（x402）にする。エージェントは契約を結べず、利用量の波も大きいので、サブスクは向かない。何千もの小さな提供元に1円未満を自動で分配する仕組みこそ、ブロックチェーンが意味を持つところ。
- 題材は「釣り船の出航判断」。デモで直感的に伝わるため。将来は、日本の地域情報や工学・材料データなど、大手が弱い分野に絞る。
- 個人参加なので、Uniswap と支払いの保留は外した（保留は余裕があれば）。

## 出典
- https://ethglobal.com/events/agenticmarkets/prizes/
- https://x.com/ETHGlobal
- https://ethglobal.com/events/ethonline2026/info/details
- https://genfinity.io/2026/08/27/hedera-15k-bounties-ethonline-2026-agentic-ai-payment-tokenization/
- https://ethglobal.com/events/newyork2026/prizes
- https://ethglobal.com/events/buenosaires/prizes
- https://crypto.news/ai-agents-privacy-and-prediction-markets-define-ethglobal-cannes-2026-finalists/
- https://www.skale.space/blog/san-francisco-agentic-commerce-x402-hackathon-recap-winners
- https://algorand.co/blog/agentic-commerce-x402-hackathon-berlin-recap
- https://docs.x402.org/extensions/bazaar
- https://ethglobal.com/showcase/agentic-ocean-thckh
- https://ethglobal.com/showcase/data-context-market-02545

## 12/3 の追加調査（3つのエージェントで並行調査）
- **ENS 賞の条件が公開**：ENSv2 と AI エージェント。名前は Sepolia かメインネットで解決できること、動く公開デモの URL が必須、飾りは不可。例に「弱いエージェントを淘汰」。ENSv2 は 8 月に Sepolia でベータ公開。道具の版ずれの報告があるので、初日にサブドメイン作成と記録の読み書きだけ先に通す。
- **先行事例**：Teppi（x402 の窓口に実際に払い、正誤を確認。422 か所中 69 回が誤答なのに課金）、Assay（過去の ETHGlobal、ENS＋Hedera＋検証＋罰則）、稼働監視（x402Scout、x402station）、Coinbase x402 Bazaar、ERC-8004、Vouch、TraceRank、HOL Registry（Hedera）。
- **過去の入賞の傾向**：実際に動き HashScan で見える（Hedera Apex の Dossier は HCS に数千件の証明）、守りの仕組み、ENS を発見や身元に使う作品（AgentIndex、VeriBond、dignitas）。
- **競合のジャンル**：料金所（最多）、評判・信頼・身元（混雑）、安全対策、AI の仕事市場、DeFi、予測市場、データ市場、買い物代理、プライバシー、検査・監視（少）、仲介（少）。
- **実現性**：@x402/hedera 2.33.0（12/1 公開）。Hedera 用の公開の仲介所（x402.org、Launa、Blocky402 のテストネット版）が無料で使える。USDC に対応するかは要確認。「翌日の答え合わせ」は締切に間に合わないので、既知の答えの質問・1〜3時間先の予報・不達の検出を主にする。
- **受賞の目安（主観）**：ENS 入賞 20〜30%、Hedera 入賞 15〜25%（外部収入ゼロなら 5% 未満）。
- **Open-Meteo の無料版は非商用のみ**。デモ用の非商用利用と明記するか、気象庁など公共データを使う。
