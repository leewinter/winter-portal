terraform {
  required_version = ">= 1.7.0"
  
  
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.57"
    }
    archive = {
      source  = "hashicorp/archive"
      version = "~> 2.4"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }
}

provider "aws" {
  region  = var.aws_region
  profile = var.aws_profile != "" ? var.aws_profile : null
}

data "aws_caller_identity" "current" {}

locals {
  tags = {
    App   = var.app_name
    Stage = var.stage
  }
  artifact_dir = "${path.module}/artifacts"
  auth_invoke_url = aws_apigatewayv2_stage.auth.invoke_url
  auth_base_url = (
    length(local.auth_invoke_url) > 0 && endswith(local.auth_invoke_url, "/")
      ? substr(local.auth_invoke_url, 0, length(local.auth_invoke_url) - 1)
      : local.auth_invoke_url
  )
}

resource "random_id" "bucket" {
  byte_length = 4
}

# -----------------------------------------------------------------------------
# Lambda packages produced by `npm run build:lambdas`
# -----------------------------------------------------------------------------

data "archive_file" "events_publish" {
  type = "zip"
  source {
    filename = "index.js"
    content  = file("${local.artifact_dir}/events-publish/index.js")
  }
  output_path = "${path.module}/events-publish.zip"
}

data "archive_file" "events_list" {
  type = "zip"
  source {
    filename = "index.js"
    content  = file("${local.artifact_dir}/events-list/index.js")
  }
  output_path = "${path.module}/events-list.zip"
}

data "archive_file" "events_dispatcher" {
  type = "zip"
  source {
    filename = "index.js"
    content  = file("${local.artifact_dir}/events-dispatcher/index.js")
  }
  output_path = "${path.module}/events-dispatcher.zip"
}

data "archive_file" "auth_service" {
  type = "zip"
  source {
    filename = "index.js"
    content  = file("${local.artifact_dir}/auth-service/index.js")
  }
  output_path = "${path.module}/auth-service.zip"
}

# -----------------------------------------------------------------------------
# DynamoDB
# -----------------------------------------------------------------------------

resource "aws_dynamodb_table" "portal_events" {
  name         = "${var.app_name}-${var.stage}-events"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "pk"
  range_key    = "sk"

  attribute {
    name = "pk"
    type = "S"
  }

  attribute {
    name = "sk"
    type = "S"
  }

  attribute {
    name = "type"
    type = "S"
  }

  global_secondary_index {
    name            = "ByType"
    hash_key        = "type"
    projection_type = "ALL"
  }

  tags = local.tags
}

resource "aws_dynamodb_table" "openauth" {
  name         = "${var.app_name}-${var.stage}-openauth"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "pk"
  range_key    = "sk"

  attribute {
    name = "pk"
    type = "S"
  }

  attribute {
    name = "sk"
    type = "S"
  }

  ttl {
    attribute_name = "ttl"
    enabled        = true
  }

  tags = local.tags
}

# -----------------------------------------------------------------------------
# EventBridge
# -----------------------------------------------------------------------------

resource "aws_cloudwatch_event_bus" "portal" {
  name = "${var.app_name}-${var.stage}-bus"
  tags = local.tags
}

resource "aws_cloudwatch_event_rule" "portal" {
  name           = "${var.app_name}-${var.stage}-rule"
  event_bus_name = aws_cloudwatch_event_bus.portal.name

  event_pattern = jsonencode({
    source = [var.event_source]
  })
}

# -----------------------------------------------------------------------------
# IAM
# -----------------------------------------------------------------------------

data "aws_iam_policy_document" "lambda_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "lambda" {
  name               = "${var.app_name}-${var.stage}-lambda"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
  tags               = local.tags
}

data "aws_iam_policy_document" "lambda_logs" {
  statement {
    actions = [
      "logs:CreateLogGroup",
      "logs:CreateLogStream",
      "logs:PutLogEvents"
    ]
    resources = ["arn:aws:logs:${var.aws_region}:${data.aws_caller_identity.current.account_id}:*"]
  }
}

data "aws_iam_policy_document" "lambda_data" {
  statement {
    actions = [
      "dynamodb:PutItem",
      "dynamodb:GetItem",
      "dynamodb:UpdateItem",
      "dynamodb:Query",
      "dynamodb:DeleteItem",
      "dynamodb:DescribeTable"
    ]
    resources = [
      aws_dynamodb_table.portal_events.arn,
      "${aws_dynamodb_table.portal_events.arn}/index/*",
      aws_dynamodb_table.openauth.arn
    ]
  }

  statement {
    actions   = ["events:PutEvents"]
    resources = [aws_cloudwatch_event_bus.portal.arn]
  }
}

resource "aws_iam_role_policy" "lambda_logs" {
  role   = aws_iam_role.lambda.id
  policy = data.aws_iam_policy_document.lambda_logs.json
}

resource "aws_iam_role_policy" "lambda_data" {
  role   = aws_iam_role.lambda.id
  policy = data.aws_iam_policy_document.lambda_data.json
}

# -----------------------------------------------------------------------------
# Lambda functions
# -----------------------------------------------------------------------------

resource "aws_lambda_function" "events_publish" {
  function_name    = "${var.app_name}-${var.stage}-publish"
  role             = aws_iam_role.lambda.arn
  handler          = "index.handler"
  runtime          = "nodejs20.x"
  filename         = data.archive_file.events_publish.output_path
  source_code_hash = data.archive_file.events_publish.output_base64sha256
  timeout          = 20

  environment {
    variables = {
      EVENTS_TABLE_NAME = aws_dynamodb_table.portal_events.name
      EVENT_BUS_NAME    = aws_cloudwatch_event_bus.portal.name
      AUTH_URL          = local.auth_base_url
    }
  }

  tags = local.tags
}

resource "aws_lambda_function" "events_list" {
  function_name    = "${var.app_name}-${var.stage}-list"
  role             = aws_iam_role.lambda.arn
  handler          = "index.handler"
  runtime          = "nodejs20.x"
  filename         = data.archive_file.events_list.output_path
  source_code_hash = data.archive_file.events_list.output_base64sha256
  timeout          = 20

  environment {
    variables = {
      EVENTS_TABLE_NAME = aws_dynamodb_table.portal_events.name
      AUTH_URL          = local.auth_base_url
    }
  }

  tags = local.tags
}

resource "aws_lambda_function" "events_dispatcher" {
  function_name    = "${var.app_name}-${var.stage}-dispatcher"
  role             = aws_iam_role.lambda.arn
  handler          = "index.handler"
  runtime          = "nodejs20.x"
  filename         = data.archive_file.events_dispatcher.output_path
  source_code_hash = data.archive_file.events_dispatcher.output_base64sha256
  timeout          = 60

  environment {
    variables = {
      EVENTS_TABLE_NAME = aws_dynamodb_table.portal_events.name
    }
  }

  tags = local.tags
}

resource "aws_lambda_function" "auth" {
  function_name    = "${var.app_name}-${var.stage}-auth"
  role             = aws_iam_role.lambda.arn
  handler          = "index.handler"
  runtime          = "nodejs20.x"
  filename         = data.archive_file.auth_service.output_path
  source_code_hash = data.archive_file.auth_service.output_base64sha256
  timeout          = 30

  environment {
    variables = {
      OPENAUTH_TABLE_NAME  = aws_dynamodb_table.openauth.name
      GITHUB_CLIENT_ID     = var.github_client_id
      GITHUB_CLIENT_SECRET = var.github_client_secret
      PORTAL_URL           = var.portal_url
      STAGE_PREFIX         = var.stage
    }
  }

  tags = local.tags
}

# -----------------------------------------------------------------------------
# API Gateway - Events API
# -----------------------------------------------------------------------------

resource "aws_apigatewayv2_api" "events" {
  name                       = "${var.app_name}-${var.stage}-events"
  protocol_type              = "HTTP"
  disable_execute_api_endpoint = false
  tags = local.tags
  cors_configuration {
    allow_origins = [var.portal_url]
    allow_methods = ["GET", "POST", "OPTIONS"]
    allow_headers = ["Authorization", "Content-Type"]
  }
}

resource "aws_apigatewayv2_integration" "publish" {
  api_id                 = aws_apigatewayv2_api.events.id
  integration_type       = "AWS_PROXY"
  integration_method     = "POST"
  integration_uri        = aws_lambda_function.events_publish.invoke_arn
  payload_format_version = "2.0"
}

resource "aws_apigatewayv2_integration" "list" {
  api_id                 = aws_apigatewayv2_api.events.id
  integration_type       = "AWS_PROXY"
  integration_method     = "POST"
  integration_uri        = aws_lambda_function.events_list.invoke_arn
  payload_format_version = "2.0"
}

resource "aws_apigatewayv2_route" "post_events" {
  api_id    = aws_apigatewayv2_api.events.id
  route_key = "POST /events"
  target    = "integrations/${aws_apigatewayv2_integration.publish.id}"
}

resource "aws_apigatewayv2_route" "get_events" {
  api_id    = aws_apigatewayv2_api.events.id
  route_key = "GET /events"
  target    = "integrations/${aws_apigatewayv2_integration.list.id}"
}

resource "aws_apigatewayv2_stage" "events" {
  api_id      = aws_apigatewayv2_api.events.id
  name        = "$default"
  auto_deploy = true
  tags        = local.tags
}

resource "aws_lambda_permission" "apigw_publish" {
  statement_id  = "AllowAPIGatewayInvokePublish"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.events_publish.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.events.execution_arn}/*/*"
}

resource "aws_lambda_permission" "apigw_list" {
  statement_id  = "AllowAPIGatewayInvokeList"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.events_list.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.events.execution_arn}/*/*"
}

# -----------------------------------------------------------------------------
# API Gateway - Auth API
# -----------------------------------------------------------------------------

resource "aws_apigatewayv2_api" "auth" {
  name          = "${var.app_name}-${var.stage}-auth"
  protocol_type = "HTTP"
  tags          = local.tags
}

resource "aws_apigatewayv2_integration" "auth" {
  api_id                 = aws_apigatewayv2_api.auth.id
  integration_type       = "AWS_PROXY"
  integration_method     = "POST"
  integration_uri        = aws_lambda_function.auth.invoke_arn
  payload_format_version = "2.0"
}

resource "aws_apigatewayv2_route" "auth_any" {
  api_id    = aws_apigatewayv2_api.auth.id
  route_key = "ANY /{proxy+}"
  target    = "integrations/${aws_apigatewayv2_integration.auth.id}"
}

resource "aws_apigatewayv2_route" "auth_authorize" {
  api_id    = aws_apigatewayv2_api.auth.id
  route_key = "ANY /authorize"
  target    = "integrations/${aws_apigatewayv2_integration.auth.id}"
}

resource "aws_apigatewayv2_stage" "auth" {
  api_id      = aws_apigatewayv2_api.auth.id
  name        = "$default"
  auto_deploy = true
  tags        = local.tags
  depends_on  = [
    aws_apigatewayv2_route.auth_any,
    aws_apigatewayv2_route.auth_authorize,
  ]
}

resource "aws_lambda_permission" "apigw_auth" {
  statement_id  = "AllowAPIGatewayInvokeAuth"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.auth.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.auth.execution_arn}/*/*"
}

# -----------------------------------------------------------------------------
# Event rule target
# -----------------------------------------------------------------------------

resource "aws_cloudwatch_event_target" "portal" {
  rule      = aws_cloudwatch_event_rule.portal.name
  event_bus_name = aws_cloudwatch_event_bus.portal.name
  arn       = aws_lambda_function.events_dispatcher.arn
}

resource "aws_lambda_permission" "eventbridge_dispatcher" {
  statement_id  = "AllowEventBridgeInvoke"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.events_dispatcher.function_name
  principal     = "events.amazonaws.com"
  source_arn    = aws_cloudwatch_event_rule.portal.arn
}

# -----------------------------------------------------------------------------
# Static site bucket
# -----------------------------------------------------------------------------

resource "aws_s3_bucket" "web" {
  bucket        = "${var.app_name}-${var.stage}-${random_id.bucket.hex}"
  force_destroy = var.force_destroy_web_bucket
  tags          = local.tags
}

resource "aws_s3_bucket_public_access_block" "web" {
  bucket = aws_s3_bucket.web.id

  block_public_acls       = false
  block_public_policy     = false
  ignore_public_acls      = false
  restrict_public_buckets = false
}

resource "aws_s3_bucket_website_configuration" "web" {
  bucket = aws_s3_bucket.web.id

  index_document {
    suffix = "index.html"
  }
}
