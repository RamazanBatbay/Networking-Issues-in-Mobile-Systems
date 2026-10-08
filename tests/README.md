# Network Failure & Integration Testing Suite

## Overview
This directory contains test suites and simulation scripts designed to verify system resilience under adverse mobile network conditions.

## Required Network Failure Test Scenarios

| Scenario ID | Test Scenario | Simulation Method | Expected Result |
| :--- | :--- | :--- | :--- |
| **TC-01** | No connection before request | Airplane mode / network disallow | Serves cached data with timestamp cue. Blocks unconfirmed write actions. |
| **TC-02** | Loss after submitting POST request | Drops network mid-flight | HTTP timeout occurs. Reconnection retries exact `Idempotency-Key` without double deduction. |
| **TC-03** | Request timeout | Proxy introduces 10s latency delay | Request aborts after 5.0s timeout. UI prompts safe retry. |
| **TC-04** | Read retry policy | Dropped GET packets | Retries GET up to 3 times with backoff before falling back to local cache. |
| **TC-05** | Repeated request with identical key | Re-transmits same UUID POST | Web service returns stored original HTTP response without re-processing trade. |
| **TC-06** | Restored connectivity synchronization | Network toggled off then on | Local cache synchronizes automatically with server state within 3s. |

## Network Evidence Table Format
Results will be recorded in the official Network-Failure Evidence Table during Milestone M3 & M4 testing.
