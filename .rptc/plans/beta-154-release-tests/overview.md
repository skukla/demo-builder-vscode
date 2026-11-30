# beta.154 release tests

The last thing before beta.154 is cut. Every test here is walked live, on the normal build in the
owner's dev host, and marked with its result and date. The cut waits until every test is
**passed**, or the owner has moved it out by name.

Filed 2026-11-29. Build under test: develop at `87f4aba9b` (EDS-71 merged in `1f8dee6c3`). Labels
read from the source the same day: the dashboard's **Refresh Blocks** and **Draft Examples**
(`StorefrontZone.tsx`), the "How to use:" paragraph (`shippedBlockExamples.ts`), the promote refusal
(`commercePages.ts`, `blockToolHandlers.ts`).

## Rules for every live run

- Each run that writes to Commerce, GitHub or DA.live starts on the owner's go.
- Use a throwaway project. Never reset or delete Patch Canary B2B (`skukla/patch-canary-b2b`): the
  daily patch canary reads it and a reset removes the test page it needs (beta.153 F27).
- Back to zero after every run: delete the throwaway project with its repository and DA.live site.
- A failure is written here with what was seen, then fixed, then the test is walked again.

Mark each test's **Result** line: `passed 2026-MM-DD`, or `failed 2026-MM-DD: what happened`.

## Found during the walk

| # | Seen in | What | Fix |
|---|---|---|---|

## 1. The DA.live block library without Universal Editor (EDS-71)

Plan: `.rptc/plans/block-library-without-universal-editor/overview.md` (this section is its step 9).
Part A runs now, with the B2B hold still in place. Part B needs step 8 first (the hold lifted in
`eds-demo-patches`, released, canary green), which is a cloud change on the owner's go.

### Part A: with the hold in place

#### 1.1 A new storefront's palette

1. Create a throwaway project: **Starter (B2B + B2C)**, Edge Delivery + ACCS, authoring
   **DA.live Classic**, and tick the **Isle5** block library.
2. When it finishes, open the site in DA.live, open a page, and open the block palette.
3. Expect Adobe's blocks (hero, cards and the rest the storefront has code for) and the libraries'
   blocks, each with an example, not a blank table.
4. Expect **none** of the Commerce page parts: no Cart, Checkout, Account, Orders, Returns,
   Company or Purchase Order blocks, and no header, footer or modal.
5. Expect the Templates list to show only Adobe's two templates (Product Details Page Template,
   Category Page Template).
6. Open **Catalog Menu** (Demo Builder Blocks) and **Product Recommendations** (Isle5). Expect a
   paragraph starting "**How to use:**" on each example.
7. Open an existing storefront page from DA.live's file list. Expect DA.live's own document editor,
   not the Universal Editor.

**Result:**

#### 1.2 Draft Examples and promote

1. On the project dashboard, look at **Draft Examples**. Its dot is amber only while some block
   still has a placeholder example. Note the count if it shows one.
2. If it shows a count: press it, let the agent draft one block's example, look at the page it
   shows you, and let it save. Expect that block's example in the palette after a reload, and the
   count one lower.
3. Ask the agent: "Promote commerce-cart to the block library." Expect a refusal that says
   commerce-cart is not offered in the block palette because it is one of the blocks that make up
   the Cart Page (/cart).
4. Ask the agent: "Which blocks need an example?" Expect no Commerce page parts in its answer.

**Result:**

#### 1.3 Remove a block, then bring it back

1. Ask the agent to remove one library block you can spare (for example Isle5's **Blog Tiles**).
   Confirm when it asks.
2. Expect the block gone from the palette after a reload, and its folder gone from the repository's
   `blocks/`.
3. Press **Refresh Blocks**. Expect the block still gone (the list follows the code).
4. Put the block's folder back (the agent can restore it from the library), then **Refresh Blocks**.
   Expect it back in the palette with its example.

**Result:**

#### 1.4 Add and remove a library

1. In **Configure**, untick **Isle5** and save. Expect Isle5's blocks to leave the palette, and
   Adobe's and Demo Builder Blocks' to stay.
2. Tick it again and save. Expect Isle5's blocks back, with examples.

**Result:**

#### 1.5 Reset

1. Reset the throwaway project.
2. Expect the palette as after creation (1.1, steps 3 to 6). A block promoted in 1.2 loses its
   example, since a reset puts the code back as the template had it.

**Result:**

### Part B: after the hold is lifted (step 8)

#### 1.6 The template update takes Adobe's deletion

1. Before step 8, create a second throwaway B2B storefront (it is built from the held template,
   which still has the three Universal Editor files).
2. After step 8, open **Updates** on it. Expect a storefront template update.
3. Apply it. Expect it to finish without stopping on `component-definition.json`,
   `component-models.json` or `component-filters.json`, and those three files gone from the
   repository.
4. Open DA.live's block palette. Expect it unchanged from before the update.

**Result:**

#### 1.7 A new storefront from Adobe's current template

1. After step 8, create a third throwaway B2B storefront.
2. Expect the same palette as 1.1, steps 3 to 6, from a template with no Universal Editor files.

**Result:**

#### 1.8 The patch canary stays green

1. The day after step 8, open the latest patch canary run in `skukla/eds-demo-patches`. Expect it
   green.

**Result:**
