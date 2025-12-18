# winter-portal

An opinionated boilerplate for building an event-driven portal on AWS with **Terraform**, **OpenAuth**, **EventBridge**, **DynamoDB**, and a Vite/React front end. Everything is written in TypeScript and compiled to standalone Lambda bundles via `esbuild`.

## Architecture

- **Terraform (`infra/`)** provisions:
  - DynamoDB tables for portal events and OpenAuth storage.
  - An EventBridge bus/rule combo that forwards events to an analytics dispatcher Lambda.
  - Two HTTP APIs (API Gateway v2) for the event ingestion endpoints and the OpenAuth issuer.
  - IAM roles/policies plus Lambda functions for publish, list, dispatcher, and auth flows.
  - An S3 website bucket that serves the compiled React frontend.
- **Functions (`packages/functions/`)** contain all Lambda handlers. They are bundled with `esbuild` into `infra/artifacts/` before Terraform packaging.
- **Front end (`packages/web/`)** is a Vite + React SPA. Build the static assets and upload them to the Terraform-managed S3 bucket.

```
React (Vite) --> API Gateway --> Lambda (publish) --> DynamoDB + EventBridge
                                               \--> EventBridge Rule --> Lambda (dispatcher)
React <--> OpenAuth API (Lambda) --> DynamoDB (auth state)
```

## Getting started

1. **Install dependencies**
   ```bash
   npm install
   (cd packages/web && npm install)
   ```
2. **Configure Terraform**
   ```bash
   cp infra/terraform.tfvars.example infra/terraform.tfvars
   # Edit infra/terraform.tfvars with your AWS region/stage and GitHub OAuth secrets
   ```
   See `infra/README.md` for detailed GitHub OAuth client/secret generation steps.
3. **Bootstrap Terraform (first run)**
   ```bash
   npm run tf:init
   ```
4. **Build Lambda bundles & apply the plan**
   ```bash
   npm run tf:apply   # runs build:lambdas under the hood
   ```
   Use `npm run tf:plan` to inspect changes or `npm run tf:destroy` to remove everything.
5. **Deploy the React frontend**
   ```bash
   npm run build:web
   BUCKET=$(terraform -chdir=infra output -raw web_bucket_name)
   aws s3 sync packages/web/dist "s3://$BUCKET"
   ```

## Lambda handlers

| Route / Trigger | File                                              | Description                                               |
|-----------------|---------------------------------------------------|-----------------------------------------------------------|
| `POST /events`  | `packages/functions/src/events/publish.ts`        | Validates/authenticates requests, stores & publishes data |
| `GET /events`   | `packages/functions/src/events/list.ts`           | Lists events filtered by `type` query parameter           |
| EventBridge     | `packages/functions/src/events/dispatcher.ts`     | Maintains aggregated counters per event type              |
| Auth API        | `packages/functions/src/auth/server.ts`           | Hosts the OpenAuth issuer (GitHub + password providers)   |

All event APIs require a valid OpenAuth token. Terraform injects the necessary environment variables (table names, bus name, auth URL, GitHub secrets) into each Lambda.

## Customising

- **Terraform**: tweak `infra/variables.tf` for regions/stage naming or modify resources in `infra/main.tf`.
- **OpenAuth providers**: edit `packages/functions/src/auth/server.ts` and re-run `npm run build:lambdas` before `terraform apply`.
- **Frontend**: update `packages/web` and re-run `npm run build:web` followed by an `aws s3 sync`.

## Useful commands

| Command               | Description                                      |
|-----------------------|--------------------------------------------------|
| `npm run build:lambdas` | Bundles Lambda handlers into `infra/artifacts/` |
| `npm run tf:plan`       | Builds bundles and runs `terraform plan`        |
| `npm run tf:apply`      | Builds bundles and applies the Terraform plan   |
| `npm run tf:destroy`    | Destroys all Terraform-managed infra            |
| `npm run build:web`     | Builds the React SPA ready for S3 upload        |

## Notes

- You must run `npm run build:lambdas` before any Terraform plan/apply so that the bundle files referenced by `archive_file` exist.
- GitHub OAuth secrets live in `infra/terraform.tfvars`. Consider using environment variables or Terraform Cloud/Workspaces for production.
- The S3 bucket hosts a static website. For production hardened setups, front it with CloudFront and lock down public bucket access.
