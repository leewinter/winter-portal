# Setting up CI/CD

GitHub Actions
   ↓ (OIDC token)
AWS IAM OIDC Provider (token.actions.githubusercontent.com)
   ↓
IAM Role (assume via sts:AssumeRoleWithWebIdentity)
   ↓
Deploy permissions (Terraform / SAM / CDK / ECS / etc.)

## Step 1 – Create the GitHub OIDC provider in AWS

You do this once per AWS account.

Console (quickest)

IAM → Identity providers → Add provider

Provider type: OpenID Connect

Provider URL:

`https://token.actions.githubusercontent.com`

Audience:

`sts.amazonaws.com`

AWS will auto-populate the thumbprints.

## Step 2 – Create an IAM role GitHub can assume

Trust policy (the important bit)

This restricts who can deploy:

Your org

Your repo(s)

Optionally branch / environment

``` JSON
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Federated": "arn:aws:iam::123456789012:oidc-provider/token.actions.githubusercontent.com"
      },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com"
        },
        "StringLike": {
          "token.actions.githubusercontent.com:sub": "repo:my-org/my-repo:*"
        }
      }
    }
  ]
}
```

## Step 3 – Attach deployment permissions

Attach only what this pipeline needs.

Example: Terraform + ECS + ECR + IAM read

``` YAML
resource "aws_iam_role_policy" "github_deploy_policy" {
  role = aws_iam_role.github_deploy.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect = "Allow"
        Action = [
          "ecs:*",
          "ecr:*",
          "iam:PassRole",
          "cloudformation:*",
          "logs:*",
          "s3:*"
        ]
        Resource = "*"
      }
    ]
  })
}
```

💡 Tip: Keep a separate role per environment (deploy-dev, deploy-prod).

## Step 4 – Configure GitHub Actions

Workflow permissions (mandatory)
``` YAML
permissions:
  id-token: write
  contents: read
```

Assume the role in GitHub Actions
``` YAML
- name: Configure AWS credentials
  uses: aws-actions/configure-aws-credentials@v4
  with:
    role-to-assume: arn:aws:iam::123456789012:role/github-deploy-role
    aws-region: eu-west-2
```


That’s it.
No secrets. No AWS keys. No rotation.

## Step 5 – Deploy as normal

``` YAML
- name: Terraform Apply
  run: |
    terraform init
    terraform apply -auto-approve
```