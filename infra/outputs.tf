output "events_api_url" {
  value = aws_apigatewayv2_stage.events.invoke_url
}

output "auth_api_url" {
  value = (
    length(aws_apigatewayv2_stage.auth.invoke_url) > 0 && endswith(aws_apigatewayv2_stage.auth.invoke_url, "/")
      ? substr(aws_apigatewayv2_stage.auth.invoke_url, 0, length(aws_apigatewayv2_stage.auth.invoke_url) - 1)
      : aws_apigatewayv2_stage.auth.invoke_url
  )
}

output "events_table_name" {
  value = aws_dynamodb_table.portal_events.name
}

output "openauth_table_name" {
  value = aws_dynamodb_table.openauth.name
}

output "event_bus_name" {
  value = aws_cloudwatch_event_bus.portal.name
}

output "web_bucket_name" {
  value = aws_s3_bucket.web.bucket
}

output "web_bucket_website" {
  value = aws_s3_bucket_website_configuration.web.website_endpoint
}
