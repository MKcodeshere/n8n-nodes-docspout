import type { IAuthenticateGeneric, ICredentialTestRequest, ICredentialType, Icon, INodeProperties } from "n8n-workflow";

export class DocspoutApi implements ICredentialType {
  name = "docspoutApi";
  displayName = "Docspout API";
  icon: Icon = "file:../nodes/Docspout/docspout.svg";
  documentationUrl = "https://docspout.com/docs";
  properties: INodeProperties[] = [
    { displayName: "API Key", name: "apiKey", type: "string", typeOptions: { password: true }, default: "", description: "Starts with sk_live_ or sk_test_. Test keys add a TEST mark and are free." },
    { displayName: "Base URL", name: "baseUrl", type: "string", default: "https://docspout.com" },
  ];
  authenticate: IAuthenticateGeneric = { type: "generic", properties: { headers: { Authorization: "=Bearer {{$credentials.apiKey}}" } } };
  test: ICredentialTestRequest = { request: { baseURL: "={{$credentials.baseUrl}}", url: "/v1/usage" } };
}
