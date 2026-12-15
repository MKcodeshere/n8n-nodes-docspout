import type {
  IDataObject,
  IExecuteFunctions,
  ILoadOptionsFunctions,
  INodeExecutionData,
  INodePropertyOptions,
  INodeType,
  INodeTypeDescription,
  ResourceMapperField,
  ResourceMapperFields,
} from "n8n-workflow";
import { NodeConnectionTypes, NodeOperationError } from "n8n-workflow";

type JsonSchema = { type?: string; properties?: Record<string, JsonSchema>; required?: string[]; items?: JsonSchema };

async function api(ctx: IExecuteFunctions | ILoadOptionsFunctions, method: "GET" | "POST", path: string, body?: IDataObject, headers: IDataObject = {}) {
  const credentials = await ctx.getCredentials("docspoutApi");
  return ctx.helpers.httpRequestWithAuthentication.call(ctx, "docspoutApi", {
    method,
    url: `${String(credentials.baseUrl).replace(/\/$/, "")}${path}`,
    json: true,
    headers,
    ...(body ? { body } : {}),
  });
}

function fieldType(schema: JsonSchema): ResourceMapperField["type"] {
  if (schema.type === "number") return "number";
  if (schema.type === "boolean") return "boolean";
  if (schema.type === "array" || schema.type === "object") return "object";
  return "string";
}

export class Docspout implements INodeType {
  description: INodeTypeDescription = {
    displayName: "Docspout",
    name: "docspout",
    icon: "file:docspout.svg",
    group: ["transform"],
    version: 1,
    subtitle: '={{$parameter["operation"]}}',
    description: "Render PDFs from your templates",
    defaults: { name: "Docspout" },
    inputs: [NodeConnectionTypes.Main],
    outputs: [NodeConnectionTypes.Main],
    usableAsTool: true,
    credentials: [{ name: "docspoutApi", required: true }],
    properties: [
      {
        displayName: "Operation",
        name: "operation",
        type: "options",
        noDataExpression: true,
        options: [
          { name: "Render PDF", value: "render", action: "Render a PDF" },
          { name: "Create Batch", value: "batch", action: "Create a batch of documents" },
        ],
        default: "render",
      },
      {
        displayName: "Template Name or ID",
        name: "template",
        type: "options",
        description: 'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
        typeOptions: { loadOptionsMethod: "getTemplates" },
        default: "",
        required: true,
      },
      {
        displayName: "Fields",
        name: "fields",
        type: "resourceMapper",
        default: { mappingMode: "defineBelow", value: null },
        typeOptions: { loadOptionsDependsOn: ["template"], resourceMapper: { resourceMapperMethod: "getFields", mode: "add", fieldWords: { singular: "field", plural: "fields" }, addAllFields: true, multiKeyMatch: false } },
        displayOptions: { show: { operation: ["render"] } },
      },
      { displayName: "Rows (JSON Array)", name: "rows", type: "json", default: "[]", displayOptions: { show: { operation: ["batch"] } }, description: "One object per document" },
      { displayName: "Webhook URL", name: "webhookUrl", type: "string", default: "", displayOptions: { show: { operation: ["batch"] } } },
      {
        displayName: "Output",
        name: "output",
        type: "options",
        options: [
          { name: "Link to the PDF", value: "url" },
          { name: "PDF as Binary Data", value: "binary" },
        ],
        default: "url",
        displayOptions: { show: { operation: ["render"] } },
      },
      { displayName: "File Name", name: "filename", type: "string", default: "", displayOptions: { show: { operation: ["render"] } } },
      {
        displayName: "Idempotency Key",
        name: "idempotencyKey",
        type: "string",
        default: "",
        description: "Leave empty to use the execution, node and item, which only covers a step re-run inside one execution. A webhook redelivery or Retry execution gets a new execution ID, so set a business ID that stays the same per item, such as the Stripe invoice ID or order ID. At most 255 characters.",
      },
    ],
  };

  methods = {
    loadOptions: {
      async getTemplates(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
        const res = (await api(this, "GET", "/v1/templates")) as { data: { id: string; name: string; description: string }[] };
        return res.data.map((t) => ({ name: t.name, value: t.id, description: t.description }));
      },
    },
    resourceMapping: {
      async getFields(this: ILoadOptionsFunctions): Promise<ResourceMapperFields> {
        const template = this.getNodeParameter("template", "") as string;
        if (!template) return { fields: [] };
        const res = (await api(this, "GET", `/v1/templates/${template}`)) as { fields: JsonSchema };
        const required = new Set(res.fields.required ?? []);
        return {
          fields: Object.entries(res.fields.properties ?? {}).map(([id, schema]) => ({
            id,
            displayName: id,
            required: required.has(id),
            defaultMatch: false,
            display: true,
            type: fieldType(schema),
          })),
        };
      },
    },
  };

  async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
    const items = this.getInputData();
    const out: INodeExecutionData[] = [];
    const executionId = this.getExecutionId();
    for (let i = 0; i < items.length; i++) {
      const operation = this.getNodeParameter("operation", i) as string;
      const template = this.getNodeParameter("template", i) as string;
      // Without a key of your own, the key comes from the execution and item. n8n's Retry execution starts a
      // new execution, so only a key of your own survives it.
      // String() because an expression such as {{ $json.id }} can return a number.
      const custom = String(this.getNodeParameter("idempotencyKey", i, "") ?? "").trim();
      const idempotency = { "Idempotency-Key": custom || `n8n-${executionId}-${this.getNode().id}-${i}` };
      if (operation === "batch") {
        const raw = this.getNodeParameter("rows", i) as string | IDataObject[];
        const rows = typeof raw === "string" ? (JSON.parse(raw) as IDataObject[]) : raw;
        const webhookUrl = this.getNodeParameter("webhookUrl", i) as string;
        const res = (await api(this, "POST", "/v1/batches", { template, rows, ...(webhookUrl ? { webhook_url: webhookUrl } : {}) }, idempotency)) as IDataObject;
        out.push({ json: res, pairedItem: i });
        continue;
      }
      const mapped = this.getNodeParameter("fields.value", i, {}) as IDataObject;
      const filename = this.getNodeParameter("filename", i) as string;
      const output = this.getNodeParameter("output", i) as string;
      const res = (await api(this, "POST", "/v1/renders", { template, data: mapped, ...(filename ? { filename } : {}) }, idempotency)) as IDataObject;
      if (res.status !== "succeeded") throw new NodeOperationError(this.getNode(), `Render ${String(res.status)}: ${JSON.stringify(res.error ?? {})}`, { itemIndex: i });
      if (output === "binary") {
        const pdf = (await this.helpers.httpRequest({ method: "GET", url: String(res.url), encoding: "arraybuffer" })) as ArrayBuffer;
        const binary = await this.helpers.prepareBinaryData(Buffer.from(pdf), filename || `${String(res.id)}.pdf`, "application/pdf");
        out.push({ json: res, binary: { data: binary }, pairedItem: i });
      } else out.push({ json: res, pairedItem: i });
    }
    return [out];
  }
}
