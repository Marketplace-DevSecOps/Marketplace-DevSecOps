variable "region" {
  description = "Region of the state bucket. The organization SCP only allows eu-north-1."
  type        = string
  default     = "eu-north-1"
}

variable "project" {
  description = "Project name used in the bucket name and tags."
  type        = string
  default     = "marketplace"
}

variable "force_destroy" {
  description = "Allow `terraform destroy` to delete the state bucket even if it still holds object versions. Keep false until the main stack is destroyed and its state exported."
  type        = bool
  default     = false
}