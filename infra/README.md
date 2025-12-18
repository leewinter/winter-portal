# Infrastructure Notes

## Generating GitHub OAuth credentials

The OpenAuth issuer in `packages/functions/src/auth/server.ts` expects the GitHub OAuth app credentials that Terraform passes into the `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` environment variables. Follow the steps below to provision those values safely:

1. Deploy the stack once (or run `terraform -chdir=infra output -raw auth_api_url` after an apply) so you know the Auth API invoke URL. It looks like `https://abc123.execute-api.us-east-1.amazonaws.com/dev`.
2. In GitHub, navigate to **Settings -> Developer settings -> OAuth Apps -> New OAuth App**.
3. Fill the form with:
   - **Application name**: anything meaningful (for example `Winter Portal Dev`).
   - **Homepage URL**: the same URL you use for `portal_url` in `infra/terraform.tfvars` (defaults to `http://localhost:5173` for local testing).
   - **Authorization callback URL**: your Auth API invoke URL plus `/github/callback`, for example `https://abc123.execute-api.us-east-1.amazonaws.com/dev/github/callback`.
4. After the app is created, copy the **Client ID** into the `github_client_id` entry inside `infra/terraform.tfvars`.
5. Click **Generate a new client secret**, copy the value once, and paste it into `github_client_secret` inside the same `terraform.tfvars` file. Keep this secret out of source control (the provided `.gitignore` already ignores `infra/terraform.tfvars`).

Example `infra/terraform.tfvars` block:

```hcl
github_client_id     = "Iv1.abc123..."
github_client_secret = "ghs_XXXXXXXXXXXXXXXXXXXX"
```

Whenever you rotate the GitHub secret, update the values in `infra/terraform.tfvars` and rerun `npm run tf:apply` (or at least `terraform -chdir=infra apply`) so the Lambda environment picks up the fresh credentials. You can verify the configuration end-to-end by navigating to `${auth_api_url}/github/authorize` and confirming GitHub prompts you with the new OAuth app branding.
