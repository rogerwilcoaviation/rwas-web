#!/usr/bin/env python3
"""
publish_social.py
=================
Manages social media publishing for RWAS blog articles.

Commands:
  python3 publish_social.py --list-pending         List articles with pending social posts
  python3 publish_social.py --preview <article-id>  Show social post previews for approval
  python3 publish_social.py --approve <article-id> <platform>  Mark a social post as approved
  python3 publish_social.py --publish <article-id> <platform>  Publish to platform (requires API keys)

Platforms: facebook, instagram

Facebook Publishing (Graph API):
  Requires FB_PAGE_ID and FB_PAGE_TOKEN environment variables.
  Posts to a Facebook Page as a status update.

Instagram Publishing (Graph API):
  Requires IG_BUSINESS_ACCOUNT_ID and IG_ACCESS_TOKEN environment variables.
  Note: Instagram API requires an image URL for posts. Text-only posts
  can be created as captions on an image. For text-only, you'll need
  to provide a default brand image URL.

Environment variables (set in Jerry's env or .env file):
  FB_PAGE_ID          - Facebook Page ID
  FB_PAGE_TOKEN       - Facebook Page access token (long-lived)
  IG_BUSINESS_ACCOUNT_ID - Instagram Business Account ID
  IG_ACCESS_TOKEN     - Instagram/Facebook access token
  IG_DEFAULT_IMAGE    - URL to default RWAS brand image for IG posts

Setup guide:
  1. Create a Meta Developer App at developers.facebook.com
  2. Add Facebook Login and Instagram Graph API products
  3. Connect your RWAS Facebook Page
  4. Generate a long-lived Page access token
  5. Set env vars in ~/.rwas_social_env and source in Jerry's shell profile
"""

import json
import os
import re
import ssl
import sys
import urllib.request
import urllib.parse
import urllib.error
import time
from datetime import datetime, timezone

REPO_ROOT = os.path.expanduser("~/projects/rwas-web")
JSON_PATH = os.path.join(REPO_ROOT, "public", "blog-articles.json")

_FALLBACK_CA_BUNDLES = (
    "/opt/homebrew/etc/openssl@4/cert.pem",
    "/opt/homebrew/etc/openssl@3/cert.pem",
    "/opt/homebrew/etc/ca-certificates/cert.pem",
    "/etc/ssl/cert.pem",
    "/private/etc/ssl/cert.pem",
)


def _is_readable_ca_file(path):
    """Return True if path points to a readable, non-empty regular CA file."""
    return bool(
        path
        and os.path.isfile(path)
        and os.access(path, os.R_OK)
        and os.path.getsize(path) > 0
    )


def _build_ssl_context():
    """Build a verified SSLContext, ignoring empty or broken SSL_CERT_FILE overrides."""
    candidates = []
    seen = set()

    def add_candidate(path):
        p = (path or "").strip()
        if p and p not in seen:
            seen.add(p)
            candidates.append(p)

    add_candidate(os.environ.get("SSL_CERT_FILE", ""))

    try:
        import certifi
        add_candidate(certifi.where())
    except Exception:
        pass

    default_paths = ssl.get_default_verify_paths()
    add_candidate(getattr(default_paths, "cafile", ""))
    add_candidate(getattr(default_paths, "openssl_cafile", ""))

    for fallback in _FALLBACK_CA_BUNDLES:
        add_candidate(fallback)

    for cafile in candidates:
        if not _is_readable_ca_file(cafile):
            continue
        try:
            ctx = ssl.create_default_context(cafile=cafile)
            ctx.check_hostname = True
            ctx.verify_mode = ssl.CERT_REQUIRED
            return ctx
        except (ssl.SSLError, OSError):
            continue

    ctx = ssl.create_default_context()
    ctx.check_hostname = True
    ctx.verify_mode = ssl.CERT_REQUIRED
    return ctx


def _urlopen(req_or_url, timeout=30):
    """Open URL with verified SSLContext and explicit timeout."""
    return urllib.request.urlopen(req_or_url, context=_build_ssl_context(), timeout=timeout)


def _normalize_media_url(url_or_path):
    """Normalize image paths/URLs to canonical www.rogerwilcoaviation.com where appropriate."""
    value = (url_or_path or "").strip()
    if not value:
        return ""
    if value.startswith("/"):
        return f"https://www.rogerwilcoaviation.com{value}"
    return re.sub(
        r"^https?://rogerwilcoaviation\.com(/images/.*)$",
        r"https://www.rogerwilcoaviation.com\1",
        value,
    )


def _sanitize_error_detail(detail, token=""):
    """Redact access tokens from HTTP error response details before logging."""
    cleaned = re.sub(r"(access_token=)[^&\s\"']+", r"\1<redacted>", detail or "")
    if token:
        cleaned = cleaned.replace(token, "<redacted>")
    return cleaned

def load_data():
    with open(JSON_PATH, 'r') as f:
        return json.load(f)

def save_data(data):
    data["meta"]["last_updated"] = datetime.now(timezone.utc).isoformat()
    with open(JSON_PATH, 'w') as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
        f.write("\n")

def list_pending():
    data = load_data()
    pending = []
    for art in data["articles"]:
        social = art.get("social", {})
        for platform, post in social.items():
            if post.get("status") == "pending":
                pending.append((art["id"], art["title"][:50], platform, post["status"]))
    if not pending:
        print("No pending social posts.")
        return
    print(f"{'Article ID':<45} {'Platform':<12} {'Status'}")
    print("-" * 70)
    for aid, title, plat, status in pending:
        print(f"{title:<45} {plat:<12} {status}")

def preview(article_id):
    data = load_data()
    art = next((a for a in data["articles"] if a["id"] == article_id), None)
    if not art:
        print(f"ERROR: Article '{article_id}' not found"); return
    social = art.get("social", {})
    print(f"Article: {art['title']}")
    print(f"Status:  {art['status']}")
    print("=" * 60)
    for platform, post in social.items():
        print(f"\n--- {platform.upper()} [{post['status']}] ---")
        print(post["text"])
        print()

def approve_post(article_id, platform):
    data = load_data()
    art = next((a for a in data["articles"] if a["id"] == article_id), None)
    if not art:
        print(f"ERROR: Article '{article_id}' not found"); return
    if platform not in art.get("social", {}):
        print(f"ERROR: No {platform} post found for this article"); return
    art["social"][platform]["status"] = "approved"
    art["social"][platform]["approved_at"] = datetime.now(timezone.utc).isoformat()
    save_data(data)
    print(f"OK: {platform} post for '{article_id}' approved. Ready to publish.")

def publish_facebook(article_id):
    page_id = os.environ.get("FB_PAGE_ID", "")
    token = os.environ.get("FB_PAGE_TOKEN", "")
    if not page_id or not token:
        print("ERROR: FB_PAGE_ID and FB_PAGE_TOKEN environment variables required.")
        print("Set these in ~/.rwas_social_env")
        return False

    data = load_data()
    art = next((a for a in data["articles"] if a["id"] == article_id), None)
    if not art:
        print(f"ERROR: Article '{article_id}' not found"); return False

    post = art.get("social", {}).get("facebook", {})
    if post.get("status") not in ("approved", "pending"):
        print(f"ERROR: Facebook post status is '{post.get('status')}', expected 'approved'")
        return False

    message = post["text"]
    image_urls = [_normalize_media_url(u) for u in post.get("image_urls", []) if (u or "").strip()]
    image_path = art.get("image", "")
    image_url = _normalize_media_url(image_path)

    try:
        if len(image_urls) > 1:
            photo_ids = []
            for photo_url in image_urls:
                url = f"https://graph.facebook.com/v19.0/{page_id}/photos"
                params = urllib.parse.urlencode({
                    "url": photo_url,
                    "published": "false",
                    "access_token": token,
                }).encode()
                req = urllib.request.Request(url, data=params, method="POST")
                with _urlopen(req) as resp:
                    photo_ids.append(json.loads(resp.read())["id"])

            url = f"https://graph.facebook.com/v19.0/{page_id}/feed"
            params = urllib.parse.urlencode({
                "message": message,
                "attached_media": json.dumps(
                    [{"media_fbid": photo_id} for photo_id in photo_ids]
                ),
                "access_token": token,
            }).encode()
            req = urllib.request.Request(url, data=params, method="POST")
            with _urlopen(req) as resp:
                result = json.loads(resp.read())
                post_id = result.get("id", "unknown")
        elif image_url:
            url = f"https://graph.facebook.com/v19.0/{page_id}/photos"
            params = urllib.parse.urlencode({"url": image_url, "caption": message, "access_token": token}).encode()
            req = urllib.request.Request(url, data=params, method="POST")
            with _urlopen(req) as resp:
                result = json.loads(resp.read())
                post_id = result.get("post_id") or result.get("id", "unknown")
        else:
            url = f"https://graph.facebook.com/v19.0/{page_id}/feed"
            params = urllib.parse.urlencode({"message": message, "access_token": token}).encode()
            req = urllib.request.Request(url, data=params, method="POST")
            with _urlopen(req) as resp:
                result = json.loads(resp.read())
                post_id = result.get("id", "unknown")

        art["social"]["facebook"]["status"] = "published"
        art["social"]["facebook"]["published_at"] = datetime.now(timezone.utc).isoformat()
        art["social"]["facebook"]["post_id"] = post_id
        save_data(data)
        print(f"OK: Published to Facebook. Post ID: {post_id}")
        return True
    except urllib.error.HTTPError as e:
        detail = _sanitize_error_detail(e.read().decode("utf-8", errors="replace"), token)
        print(f"ERROR: Facebook publish failed: HTTP {e.code}: {detail}")
        return False
    except Exception as e:
        print(f"ERROR: Facebook publish failed: {_sanitize_error_detail(str(e), token)}")
        return False

def publish_instagram(article_id):
    account_id = os.environ.get("IG_BUSINESS_ACCOUNT_ID", "")
    token = os.environ.get("IG_ACCESS_TOKEN", "")
    fallback_image_url = os.environ.get("IG_DEFAULT_IMAGE", "")

    if not account_id or not token:
        print("ERROR: IG_BUSINESS_ACCOUNT_ID and IG_ACCESS_TOKEN required.")
        return False

    data = load_data()
    art = next((a for a in data["articles"] if a["id"] == article_id), None)
    if not art:
        print(f"ERROR: Article '{article_id}' not found"); return False

    post = art.get("social", {}).get("instagram", {})
    if post.get("status") not in ("approved", "pending"):
        print(f"ERROR: Instagram post status is '{post.get('status')}', expected 'approved'")
        return False

    article_image = post.get("image_url") or art.get("image", "")
    image_url = _normalize_media_url(article_image) or _normalize_media_url(fallback_image_url)
    if not image_url:
        print("ERROR: Article image or IG_DEFAULT_IMAGE required (URL to image for post).")
        return False

    caption = post["text"]

    def wait_for_container(container_id):
        status_url = (
            f"https://graph.facebook.com/v19.0/{container_id}"
            f"?fields=status_code&access_token={urllib.parse.quote(token)}"
        )
        for _ in range(12):
            with _urlopen(status_url) as status_resp:
                status = json.loads(status_resp.read()).get("status_code")
            if status == "FINISHED":
                return
            if status == "ERROR":
                raise RuntimeError(f"Instagram container {container_id} failed processing")
            time.sleep(5)
        raise RuntimeError(f"Instagram container {container_id} was not ready after 60 seconds")

    # Step 1: Create a single-image container or a carousel container.
    create_url = f"https://graph.facebook.com/v19.0/{account_id}/media"

    try:
        image_urls = [_normalize_media_url(u) for u in post.get("image_urls", []) if (u or "").strip()]
        if len(image_urls) > 1:
            child_ids = []
            for child_url in image_urls:
                child_params = urllib.parse.urlencode({
                    "image_url": child_url,
                    "is_carousel_item": "true",
                    "access_token": token,
                }).encode()
                req = urllib.request.Request(create_url, data=child_params, method="POST")
                with _urlopen(req) as resp:
                    child_id = json.loads(resp.read())["id"]
                wait_for_container(child_id)
                child_ids.append(child_id)

            parent_params = urllib.parse.urlencode({
                "media_type": "CAROUSEL",
                "children": ",".join(child_ids),
                "caption": caption,
                "access_token": token,
            }).encode()
            req = urllib.request.Request(create_url, data=parent_params, method="POST")
            with _urlopen(req) as resp:
                container_id = json.loads(resp.read())["id"]
        else:
            params = urllib.parse.urlencode({
                "image_url": image_url,
                "caption": caption,
                "access_token": token
            }).encode()
            req = urllib.request.Request(create_url, data=params, method="POST")
            with _urlopen(req) as resp:
                container_id = json.loads(resp.read())["id"]

        # Meta may accept a container before its media has finished processing.
        wait_for_container(container_id)

        # Step 2: Publish the container
        pub_url = f"https://graph.facebook.com/v19.0/{account_id}/media_publish"
        pub_params = urllib.parse.urlencode({
            "creation_id": container_id,
            "access_token": token
        }).encode()
        req2 = urllib.request.Request(pub_url, data=pub_params, method="POST")
        with _urlopen(req2) as resp2:
            result2 = json.loads(resp2.read())
            media_id = result2.get("id", "unknown")

        art["social"]["instagram"]["status"] = "published"
        art["social"]["instagram"]["published_at"] = datetime.now(timezone.utc).isoformat()
        art["social"]["instagram"]["media_id"] = media_id
        save_data(data)
        print(f"OK: Published to Instagram. Media ID: {media_id}")
        return True
    except urllib.error.HTTPError as e:
        detail = _sanitize_error_detail(e.read().decode("utf-8", errors="replace"), token)
        print(f"ERROR: Instagram publish failed: HTTP {e.code}: {detail}")
        return False
    except Exception as e:
        print(f"ERROR: Instagram publish failed: {_sanitize_error_detail(str(e), token)}")
        return False

if __name__ == "__main__":
    args = sys.argv[1:]
    if "--json-path" in args:
        idx = args.index("--json-path")
        if idx + 1 >= len(args):
            print("ERROR: --json-path requires a file path")
            sys.exit(1)
        JSON_PATH = os.path.expanduser(args[idx + 1])
        args = args[:idx] + args[idx + 2:]

    if len(args) < 1:
        print("Usage: publish_social.py [--json-path <path>] --list-pending | --preview <id> | --approve <id> <platform> | --publish <id> <platform>")
        sys.exit(1)

    cmd = args[0]

    if cmd == "--list-pending":
        list_pending()
    elif cmd == "--preview" and len(args) >= 2:
        preview(args[1])
    elif cmd == "--approve" and len(args) >= 3:
        approve_post(args[1], args[2])
    elif cmd == "--publish" and len(args) >= 3:
        platform = args[2]
        article_id = args[1]
        if platform == "facebook":
            sys.exit(0 if publish_facebook(article_id) else 1)
        elif platform == "instagram":
            sys.exit(0 if publish_instagram(article_id) else 1)
        else:
            print(f"ERROR: Unknown platform '{platform}'. Use: facebook, instagram")
            sys.exit(1)
    else:
        print("Invalid command. Use --list-pending, --preview, --approve, or --publish")
        sys.exit(1)
