---
id: DI-38
kind: fix
area: data-installer
needs: []
value: high
status: shipped
---

# Bodea from our library sells a 7,500 rack for 10 to its best customers

Found 2026-12-04 in the beta.154 walk (W1), with a private copy of the datapack on the test website.

`bodea@main` in the datapack library holds 60 prices for customer groups. The original gives 42 of them as
a percentage off (`extension_attributes.percentage_value`). Ours gives the percentage as the price itself:
`{"customer_group_id": "Platinum Buyer", "qty": 1, "value": 10}` on a product of 7,500. So a buyer in Platinum
Buyer or ServerSavvy Solutions sees prices of 10, 5 or 18. Three of the cable's quantity prices also had
other values than the original. Every SC who installed Bodea from the library since 2026-11-03 has this.

**The cause is the datapack, not the install.** The engine sends `percentage_value` on as it is
(`toCommerceProduct`, `productsKind.ts`). The tool that rebuilt the zips on 2026-11-03 read only the price
and the quantity, not whether the price was a percentage. That tool is outside this repository. No other
library datapack has prices for customer groups (checked all 11 rebuilt zips).

**The correction is made and not uploaded.** It takes the prices of every such product from the Data
Installer's own Bodea, and adds the customer group RackMaster, which one customer names (DI-22's open part).
It carries only `products` and `customer_groups`. The library before it, and the corrected file, are kept on
the owner's Mac.

## What to do

1. Upload it with `add_datapack_from_file` and `update: true`, with the owner's yes. Read it back and compare.
2. A live install of a private copy with the corrected prices: a Platinum buyer's price on the rack is 6,750.
3. An SC who installed Bodea from the library before gets the prices by installing it again (Update).
   Say so in the beta.154 notes.
4. Decide whether the install's own check should notice such prices: it compares base prices only.

## Shipped so far

- 2026-12-04  Library's bodea@main corrected with the owner's yes (products and customer_groups only), read back equal to the corrected file, nothing else changed. A private copy installed live: the rack has 10 percent off for the Platinum group. Left: a line in the beta.154 notes, and whether the check should compare such prices.
- 2026-12-09  Released in v1.0.0-beta.154
