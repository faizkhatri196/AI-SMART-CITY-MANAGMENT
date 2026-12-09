# Future Native Emergency Mesh Architecture (Bluetooth LE & Wi-Fi Direct)

> **Scope Note**: Web browsers (PWA) cannot natively form peer-to-peer Bluetooth Low Energy (BLE) or Wi-Fi Direct ad-hoc meshes due to Web Platform security sandboxing. Today's PWA implements an **offline-first IndexedDB SOS queue** with automatic synchronization once cellular/Wi-Fi connectivity returns. This document specifies the companion native mobile (Android/iOS) mesh architecture for zero-connectivity disaster zones.

## 1. System Topology

```
[Citizen Phone A (Offline)] ──BLE/Wi-Fi Direct──▶ [Relay Node B] ──BLE/Wi-Fi Direct──▶ [Gateway Phone C (Online)] ──HTTPS──▶ [CityVerse SOS API]
```

## 2. Packet Format (Compact CBOR / Binary, <= 240 bytes for BLE Extended Advertising / GATT)

| Field | Type | Description |
|---|---|---|
| `version` | `uint8` | Protocol version (`1`) |
| `msg_id` | `uuid128` (16B) | Globally unique `client_submission_id` for duplicate prevention |
| `ttl` | `uint8` | Remaining hop count (default `5`, decremented at each relay) |
| `category` | `uint8` | Enum (`0=Medical`, `1=Fire`, `2=Accident`, `3=Flood`, `4=Quake`, `5=Crime`, `6=Infra`, `7=Other`) |
| `severity` | `uint8` | Enum (`0=LOW`, `1=MODERATE`, `2=HIGH`, `3=CRITICAL`) |
| `lat_e7` / `lon_e7` | `int32` x2 | WGS84 coordinates scaled by $10^7$ |
| `timestamp` | `uint32` | Unix epoch seconds |
| `sender_sig` | `bytes[64]` | Ed25519 signature over packet body |
| `note` | `utf8` | Truncated emergency summary |

## 3. Store-and-Forward & Security Rules
- **Deduplication**: Every relay node maintains a rolling Bloom filter / LRU set of `msg_id`s for 24 hours to prevent broadcast storms.
- **Authenticity**: Packets are signed with the citizen's device Ed25519 key registered during online onboarding, preventing spoofed SOS floods.
- **Idempotent Ingestion**: When a Gateway node regains internet, it forwards packets to `POST /api/v1/citizen/sos` with `client_submission_id = msg_id`, leveraging the backend's existing idempotency constraint.
- **Explicit Status**: Sender UI displays `RELAYED_TO_MESH_PEER` (never `DISPATCHED`) until an ACK packet returns from an online gateway.
