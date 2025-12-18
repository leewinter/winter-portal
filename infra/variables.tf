variable "aws_region" {
  description = "AWS region to deploy resources into"
  type        = string
  default     = "eu-west-2"
}

variable "aws_profile" {
  description = "Optional AWS CLI profile to use"
  type        = string
  default     = ""
}

variable "app_name" {
  description = "Application name used for resource naming"
  type        = string
  default     = "winter-portal"
}

variable "stage" {
  description = "Deployment stage (dev, prod, etc.)"
  type        = string
  default     = "dev"
}

variable "github_client_id" {
  description = "GitHub OAuth application client ID for OpenAuth"
  type        = string
}

variable "github_client_secret" {
  description = "GitHub OAuth application client secret for OpenAuth"
  type        = string
  sensitive   = true
}

variable "portal_url" {
  description = "Base URL users are redirected to after OpenAuth"
  type        = string
  default     = "http://localhost:5173"
}

variable "event_source" {
  description = "Source value attached to published EventBridge events"
  type        = string
  default     = "winter-portal"
}

variable "force_destroy_web_bucket" {
  description = "If true, S3 bucket objects are removed automatically on destroy"
  type        = bool
  default     = false
}
