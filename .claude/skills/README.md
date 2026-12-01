# 外部のスキル(既存のもの。自作ではない)

`hedera-dev/hedera-skills`(Apache-2.0)から、2026/12/1 に次の3つをそのまま取り込んだ。

- `x402-payments`：Hedera での x402 支払い(402 → 署名 → 検証 → 決済)
- `hedera-consensus-service`：HCS(取引記録のトピック)
- `hedera-token-service`：HTS(USDC の association など)

注意：`x402-payments` の例は HBAR(`0.0.0`)払いと自前の facilitator が前提。
この作品は USDC(`0.0.429274`)で払うので、資産の指定と金額の単位は DESIGN.md に従う。
