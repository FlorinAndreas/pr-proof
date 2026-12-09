#!/usr/bin/env node
import * as cdk from "aws-cdk-lib";
import { PrProofStack } from "../lib/pr-proof-stack";

const app = new cdk.App();

const customDomainName = app.node.tryGetContext("domainName") as
  | string
  | undefined;
const hostedZoneId = app.node.tryGetContext("hostedZoneId") as
  | string
  | undefined;
const hostedZoneName = app.node.tryGetContext("hostedZoneName") as
  | string
  | undefined;
const certificateArn = app.node.tryGetContext("certificateArn") as
  | string
  | undefined;
const deployDashboardRaw = app.node.tryGetContext("deployDashboard") as
  | string
  | boolean
  | undefined;

const deployDashboardAssets =
  deployDashboardRaw === undefined
    ? true
    : String(deployDashboardRaw).toLowerCase() !== "false";

new PrProofStack(app, "PrProofStack", {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION ?? "us-east-1",
  },
  customDomainName,
  hostedZoneId,
  hostedZoneName,
  certificateArn,
  deployDashboardAssets,
});
