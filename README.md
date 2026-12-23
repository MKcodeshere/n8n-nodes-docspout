# n8n-nodes-docspout

An [n8n](https://n8n.io) community node for [Docspout](https://docspout.com). It renders PDFs
(invoices, receipts, certificates, reports) from templates you design in Docspout, filled with
data from your workflow.

## Install

In n8n, open **Settings → Community nodes → Install**, enter `n8n-nodes-docspout`, tick the
risk checkbox, and click **Install**. On self-hosted n8n you can also run
`npm install n8n-nodes-docspout` in your n8n custom nodes folder and restart n8n.

## Credentials

1. Sign up at [docspout.com](https://docspout.com). The free plan includes 100 PDFs a month.
2. In the Docspout dashboard, open **API keys** and create a key. Keys starting `sk_test_` are
   free and stamp a TEST mark on the PDF. Keys starting `sk_live_` make real documents.
3. In n8n, add a **Docspout API** credential and paste the key. Leave **Base URL** as
   `https://docspout.com`. n8n checks the key when you save.

## Operations

**Render PDF.** Pick a published template from the list. Its fields appear as inputs, so you can
map workflow data to them. Array fields (line items) take an array. Choose the output:

- **Link to the PDF**: the item gets `url`, `pages` and `id`.
- **PDF as Binary Data**: the PDF is attached as binary `data`, ready for a Gmail, Send Email or
  Google Drive node.

**Create Batch.** Send many rows (one JSON object per document) for one template: 50 on the
free plan, up to 10,000 on Pro. The call returns a batch id at once. Add a webhook URL to be
told when it finishes and how many rows succeeded or failed.

By default the key comes from the execution, node, item and data, so a step re-run inside one execution never double-renders. A webhook redelivery or **Retry execution** starts a new execution with a new id, so set **Idempotency Key** to a business id that stays the same, such as an order, invoice or Stripe event id (for example `{{ $json.id }}`).

## Example workflows

Import these from the [workflows folder](./workflows) with **Workflows → Import from file**. They
use the HTTP Request node, so they also work on n8n Cloud before this node is installed.

| File | What it does |
|---|---|
| `stripe-invoice-pdf-email.json` | Stripe invoice paid → invoice PDF → emailed with Gmail |
| `sheets-bulk-certificates.json` | Google Sheet rows → one certificate PDF per row, as a batch |
| `airtable-weekly-report.json` | Every Monday → Airtable records → report PDF by email |
| `webhook-retry-invoice-pdf.json` | Webhook → invoice PDF keyed on the invoice number, so a redelivered webhook returns the first PDF |

## Links

- [Docspout API docs](https://docspout.com/docs)
- [Using Docspout with n8n](https://docspout.com/use-cases/n8n-pdf-generator)
- [Report an issue](https://github.com/MKcodeshere/n8n-nodes-docspout/issues)

## License

[MIT](./LICENSE.md)
