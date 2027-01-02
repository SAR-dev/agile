# 08 — Attachments and media

Uploads go **from the browser directly to private S3-compatible storage (RustFS)** using short-lived presigned URLs; the Next.js server never proxies file bytes. The server gates every step: permission and quota before presigning, then content inspection, virus scanning, image processing and quota re-check at confirmation.

```mermaid
sequenceDiagram
    autonumber
    actor B as Browser (upload-client.ts)
    participant A as app/actions/attachments.ts
    participant U as lib/attachments/upload.ts
    participant DB as PostgreSQL
    participant S3 as RustFS (files domain)
    participant Clam as ClamAV

    B->>A: requestUploadAction(parentId, context, filename, size, mime)
    A->>U: requestUpload(ctx, input)
    U->>U: resolveUploadTarget() + assertCan<br/>(attachment:upload / page:edit / meeting edit)
    U->>U: validateUpload(): blocked ext, per-MIME max,<br/>assertQuotaFits() (25 MB file, 5 GiB default quota)
    U->>DB: tx + pg_advisory_xact_lock(hashtext(workspaceId))<br/>insert attachments row (status = pending)
    U->>S3: presignPut(key, ContentType, ContentLength, TTL 600 s)
    U-->>B: upload URL + attachment id
    B->>S3: XMLHttpRequest PUT bytes (progress / abort)
    alt upload failed or cancelled
        B->>A: cancelUploadAction()
        A->>S3: deleteObject()
        A->>DB: delete pending row
    else upload succeeded
        B->>A: confirmUploadAction(id)
        A->>U: confirmUpload(ctx, id)
        U->>S3: headObject() + fetchPrefix(4096 B)
        U->>U: fileTypeFromBuffer() magic-byte sniff<br/>delete if pe/elf/macho/dmg or size > sniffed MIME max
        U->>Clam: scanStream() zINSTREAM (if enabled)
        Note over U,Clam: infected → delete object + row<br/>scanner error → fail-closed by default
        opt image policy runAt = server & image/*
            U->>U: processImage() (PNG/JPEG/WebP, sharp)<br/>rewrite in place or derived key + WebP thumbnail
        end
        U->>DB: advisory lock → final assertQuotaFits(finalSize, declaredSize)
        U->>DB: status = ready, insert ticket_events.attachment_added
        opt video context & JOB_DISPATCH=boss
            U->>U: enqueueVideoJob() (pg-boss video.process)
        end
        U-->>B: ready attachment view
    end
```

## Validation layers

| Layer | Checks | Source |
| --- | --- | --- |
| Pre-presign | Exactly one parent (`ticketId \| commentId \| pageId \| meetingId`), permission via `resolveUploadTarget`, context resolution, `BLOCKED_EXTENSIONS`, per-MIME max bytes (`MAX_ATTACHMENT_BYTES` 25 MB, `ABSOLUTE_MAX_FILE_SIZE_BYTES` 1 GiB), file count and workspace storage quota | `lib/attachments/shared.ts`, `limits.ts`, `lib/images/context.ts` |
| Concurrency | `pg_advisory_xact_lock(hashtext(workspaceId))` wraps quota checks and row creation, so parallel uploads cannot exceed the quota | `lib/attachments/upload.ts` |
| Confirmation | Object must exist (`headObject`), magic-byte sniff with `fileTypeFromBuffer`, re-check max bytes against the **sniffed** MIME (a declared 1 B upload cannot smuggle 25 MB), ClamAV `zINSTREAM` scan | `lib/attachments/virus-scan.ts` |
| Post-scan | Per-context image policy (`instanceSettings.image_processing`), best-effort WebP thumbnail (`<key>.thumb.webp`), final quota re-check using actual size, `status = ready` | `lib/images/policy.ts`, `lib/attachments/thumbnail.ts` |

`attachments` enforces a **single parent** with a CHECK constraint, plus a unique `storage_key` of the form `${workspaceId}/${segment}/${uuid}-${sanitizeName(filename)}`. Virus scanning is configured by system admins in `/admin/settings/virus-scan` (`enabled`, `failClosed`, `timeoutMs`) together with environment switches `VIRUS_SCAN_ENABLED/HOST/PORT`; it is **fail-closed by default**.

## Downloads are permission-checked

```mermaid
flowchart LR
    Doc["Saved rich text or UI link<br/>/api/attachments/:id/download"] --> Route["app/api/attachments/[id]/download/route.ts"]
    Route --> ACL["lib/attachments/download.ts<br/>parent ACL wins over bare membership:<br/>page:view · meeting:view ·<br/>attachment:download on parent ticket project"]
    ACL --> Thumb{"?thumb=1 &<br/>thumbnail exists?"}
    Thumb -- Yes --> Key[".thumb.webp key"]
    Thumb -- No --> Orig["original storageKey"]
    Key --> Presign["presignGet(key, TTL 300 s,<br/>inline | attachment for ?download=1)"]
    Orig --> Presign
    Presign --> Resp["302 redirect to signed URL"]
```

Description images always reference `/api/attachments/<id>/download` — **never** a signed URL or external host — so saved documents remain valid after the signed URL expires and downloads always re-check current permissions. `?download=1` forces `Content-Disposition: attachment`; `?thumb=1` serves the WebP thumbnail when available. Deletion first checks whether the attachment is referenced by a ticket description or current page version, then soft-deletes the row and removes the object and thumbnail.

## Video compression and cleanup

When `JOB_DISPATCH=boss`, a video in an enabled context sets `processingStatus = 'queued'` and enqueues `video.process` (singleton key, `retryLimit: 2`, 30-minute expiry). `lib/videos/job.ts` claims `queued|processing`, streams to a temporary directory, runs `ffmpeg-static` to H.264/AAC MP4 (`-map_metadata -1`, dimension and byte caps, `keepIfSmaller`, concurrency ≤ 4), then swaps the stored object under an advisory lock. Failures retry and then mark `failed`; **the original is always kept**.

`runOrphanAttachmentCleanup()` (mirrored in `worker.js`) deletes stale `pending` rows older than 1 hour and soft-deleted rows older than 1 day along with their S3 objects.

## Icons, avatars and feedback photos

- **Profile avatars and project icons** use an `icon_key` / `avatar_key` convention: built-in presets or validated PNG/JPG/WebP uploads (no SVG uploads), served through authenticated, workspace-scoped routes with `ETag` and short caching.
- **Feedback photos** live in `feedback_photos` because `attachments` requires a workspace; they use their own two-phase flow, MIME sniff allowlist, ClamAV `scanBuffer`, metadata stripping, per-user 100 MB quota and the `feedback` image policy (server-side WebP on by default). See [13 — Personal, feedback and system admin](13-personal-feedback-admin.md).

## Next

[09 — Search, navigation and UI](09-search-navigation-ui.md) explains how users find content and move through the app.
