#!/usr/bin/env python3
"""One-time Developer ID signing setup for the TinyBench Mac app (TOOL-98).

Run on the Mac that builds releases:

    python3 macos/scripts/signing-setup.py

Reads the App Store Connect API key settings (DEVELOPMENT_TEAM, ASC_KEY_ID, ASC_ISSUER_ID,
ASC_KEY_PATH) from ~/.tinybench-macos.env, or else ~/.sevenrack-ios.env, and:

1. creates a "Developer ID Application" certificate from a new private key
   (~/.appstoreconnect/signing/devid.*, mode 600), unless one was made here before;
2. creates the build keychain ~/Library/Keychains/tinybench-build.keychain-db with a random
   password (~/.appstoreconnect/signing/tinybench-keychain.pass, mode 600), imports the
   certificate, its key and Apple's Developer ID intermediates, and adds it to the search list.

Re-run when the certificate expires (5 years): delete ~/.appstoreconnect/signing/devid.id first.
Nothing secret is printed. Python standard library plus openssl and `security` only.
"""
import base64, json, os, subprocess, time, urllib.error, urllib.request

HOME = os.path.expanduser("~")
SIGN_DIR = os.path.join(HOME, ".appstoreconnect", "signing")
KEYCHAIN = os.path.join(HOME, "Library", "Keychains", "tinybench-build.keychain-db")
PASSFILE = os.path.join(SIGN_DIR, "tinybench-keychain.pass")
INTERMEDIATES = ["https://www.apple.com/certificateauthority/DeveloperIDG2CA.cer",
                 "https://www.apple.com/certificateauthority/DeveloperIDCA.cer"]


def load_env():
    for name in (".tinybench-macos.env", ".sevenrack-ios.env"):
        p = os.path.join(HOME, name)
        if os.path.exists(p):
            env = {}
            for line in open(p):
                line = line.strip()
                if line and not line.startswith("#") and "=" in line:
                    k, v = line.split("=", 1)
                    env[k] = os.path.expandvars(v.strip().strip('"'))
            missing = [k for k in ("DEVELOPMENT_TEAM", "ASC_KEY_ID", "ASC_ISSUER_ID", "ASC_KEY_PATH") if not env.get(k)]
            if missing:
                raise SystemExit(f"signing-setup: {', '.join(missing)} missing from ~/{name}")
            return env
    raise SystemExit("signing-setup: no ~/.tinybench-macos.env or ~/.sevenrack-ios.env")


def b64url(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=")


def make_token(env):
    now = int(time.time())
    head = b64url(json.dumps({"alg": "ES256", "kid": env["ASC_KEY_ID"], "typ": "JWT"}).encode())
    body = b64url(json.dumps({"iss": env["ASC_ISSUER_ID"], "iat": now, "exp": now + 900, "aud": "appstoreconnect-v1"}).encode())
    msg = head + b"." + body
    der = subprocess.run(["openssl", "dgst", "-sha256", "-sign", env["ASC_KEY_PATH"]], input=msg, capture_output=True, check=True).stdout
    i = 2 if der[1] < 0x80 else 3
    parts = []
    for _ in range(2):
        assert der[i] == 2
        n = der[i + 1]
        parts.append(der[i + 2:i + 2 + n].lstrip(b"\0").rjust(32, b"\0"))
        i += 2 + n
    return (msg + b"." + b64url(parts[0] + parts[1])).decode()


def api(token, method, path, payload=None):
    data = json.dumps(payload).encode() if payload is not None else None
    req = urllib.request.Request("https://api.appstoreconnect.apple.com" + path, data=data, method=method,
                                 headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return resp.status, json.load(resp)
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


def path(name):
    return os.path.join(SIGN_DIR, name)


def run(*args, **kw):
    return subprocess.run(list(args), check=True, capture_output=True, **kw)


def main():
    env = load_env()
    os.makedirs(SIGN_DIR, mode=0o700, exist_ok=True)
    os.umask(0o077)

    # 1. The Developer ID Application certificate. Only the Account Holder can create one, so
    # if the API refuses, upload ~/Desktop/TinyBench-DeveloperID.csr at developer.apple.com and
    # leave the downloaded developerID_application.cer in ~/Downloads; this picks it up.
    downloaded = os.path.join(HOME, "Downloads", "developerID_application.cer")
    if not os.path.exists(path("devid.id")) and os.path.exists(downloaded) and os.path.exists(path("devid.key")):
        with open(downloaded, "rb") as src, open(path("devid.cer"), "wb") as dst:
            dst.write(src.read())
        mod = lambda *a: run("openssl", *a, text=True).stdout.split("=", 1)[-1].strip()
        if mod("x509", "-inform", "DER", "-in", path("devid.cer"), "-noout", "-modulus") != mod("rsa", "-in", path("devid.key"), "-noout", "-modulus"):
            raise SystemExit("signing-setup: ~/Downloads/developerID_application.cer was not made from TinyBench-DeveloperID.csr")
        with open(path("devid.id"), "w") as f:
            f.write("uploaded-csr")
        print("signing-setup: using the certificate downloaded from developer.apple.com")
    if os.path.exists(path("devid.id")):
        print("signing-setup: reusing the certificate made earlier (devid.id)")
    else:
        if not os.path.exists(path("devid.key")):
            run("openssl", "genrsa", "-out", path("devid.key"), "2048")
        run("openssl", "req", "-new", "-key", path("devid.key"), "-out", path("devid.csr"),
            "-subj", "/CN=TinyBench Developer ID/O=" + env["DEVELOPMENT_TEAM"])
        csr = "".join(l for l in open(path("devid.csr")).read().splitlines() if "-----" not in l)
        token = make_token(env)
        for ctype in ("DEVELOPER_ID_APPLICATION_G2", "DEVELOPER_ID_APPLICATION"):
            st, j = api(token, "POST", "/v1/certificates", {"data": {"type": "certificates", "attributes": {
                "certificateType": ctype, "csrContent": csr}}})
            if st == 201:
                break
            err = (j.get("errors") or [{}])[0]
            print(f"signing-setup: {ctype} refused (HTTP {st}): {err.get('title')} - {err.get('detail')}")
        else:
            desk = os.path.join(HOME, "Desktop", "TinyBench-DeveloperID.csr")
            with open(path("devid.csr")) as src, open(desk, "w") as dst:
                dst.write(src.read())
            os.chmod(desk, 0o644)
            raise SystemExit("signing-setup: only the Account Holder can create a Developer ID certificate. "
                             "Upload ~/Desktop/TinyBench-DeveloperID.csr at developer.apple.com "
                             "(Certificates > + > Developer ID Application), download the certificate to ~/Downloads, then run this again.")
        with open(path("devid.cer"), "wb") as f:
            f.write(base64.b64decode(j["data"]["attributes"]["certificateContent"]))
        with open(path("devid.id"), "w") as f:
            f.write(j["data"]["id"])
        print("signing-setup: certificate created:", ctype, "expires", j["data"]["attributes"]["expirationDate"])

    # 2. The build keychain.
    if not os.path.exists(PASSFILE):
        with open(PASSFILE, "w") as f:
            f.write(run("openssl", "rand", "-hex", "24", text=True).stdout.strip())
    password = open(PASSFILE).read().strip()
    if not os.path.exists(KEYCHAIN):
        run("security", "create-keychain", "-p", password, KEYCHAIN)
    run("security", "set-keychain-settings", "-lut", "21600", KEYCHAIN)
    run("security", "unlock-keychain", "-p", password, KEYCHAIN)
    run("openssl", "x509", "-inform", "DER", "-in", path("devid.cer"), "-out", path("devid.pem"))
    p12_pass = run("openssl", "rand", "-hex", "16", text=True).stdout.strip()
    export = ["openssl", "pkcs12", "-export", "-inkey", path("devid.key"), "-in", path("devid.pem"),
              "-out", path("devid.p12"), "-passout", "pass:" + p12_pass, "-name", "TinyBench Developer ID"]
    if subprocess.run(export[:3] + ["-legacy"] + export[3:], capture_output=True).returncode != 0:
        run(*export)
    subprocess.run(["security", "import", path("devid.p12"), "-k", KEYCHAIN, "-P", p12_pass,
                    "-T", "/usr/bin/codesign", "-T", "/usr/bin/security", "-T", "/usr/bin/productbuild"], capture_output=True)
    os.remove(path("devid.p12"))
    for url in INTERMEDIATES:
        dest = path(os.path.basename(url))
        urllib.request.urlretrieve(url, dest)
        subprocess.run(["security", "import", dest, "-k", KEYCHAIN], capture_output=True)
    run("security", "set-key-partition-list", "-S", "apple-tool:,apple:,codesign:", "-s", "-k", password, KEYCHAIN)
    search = [s.strip().strip('"') for s in run("security", "list-keychains", "-d", "user", text=True).stdout.split()]
    if KEYCHAIN not in search:
        run("security", "list-keychains", "-d", "user", "-s", KEYCHAIN, *search)
    out = subprocess.run(["security", "find-identity", "-v", "-p", "codesigning", KEYCHAIN], capture_output=True, text=True).stdout
    ids = [l.split('"')[1] for l in out.splitlines() if "Developer ID Application" in l]
    if not ids:
        raise SystemExit("signing-setup: the keychain has no valid Developer ID Application identity")
    print("signing-setup: keychain ready:", ids[0])


if __name__ == "__main__":
    main()
