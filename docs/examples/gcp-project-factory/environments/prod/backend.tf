terraform {
  backend "gcs" {
    bucket = "TF_STATE_BUCKET"
    prefix = "project-factory/example-app-prod"
  }
}
