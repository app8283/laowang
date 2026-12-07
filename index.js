
const http = require("http");
const axios = require("axios");
const os = require("os");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { promisify } = require("util");
const { exec: execCommand, execSync } = require("child_process");
const exec = promisify(execCommand);

const UPLOAD_URL = process.env.UPLOAD_URL || "";
const PROJECT_URL = process.env.PROJECT_URL || "";
const AUTO_ACCESS = process.env.AUTO_ACCESS || false;

const FILE_PATH = path.join(os.tmpdir(), "laowang");

const SUB_PATH = process.env.SUB_PATH || "sub33";
const PORT = process.env.SERVER_PORT || process.env.PORT || 3000;
const UUID = process.env.UUID || "9afd1229-b893-40c1-84dd-51e7ce204913";
const NEZHA_SERVER = process.env.NEZHA_SERVER || "";
const NEZHA_PORT = process.env.NEZHA_PORT || "";
const NEZHA_KEY = process.env.NEZHA_KEY || "";
const ARGO_DOMAIN = process.env.ARGO_DOMAIN || "";
const ARGO_AUTH = process.env.ARGO_AUTH || "";
const ARGO_PORT = process.env.ARGO_PORT || 8001;
const S5_PORT = process.env.S5_PORT || "";
const HY2_PORT = process.env.HY2_PORT || "";
const REALITY_PORT = process.env.REALITY_PORT || "";
const CFIP = process.env.CFIP || "saas.sin.fan";
const CFPORT = process.env.CFPORT || 443;
const NAME = process.env.NAME || "";
const CHAT_ID = process.env.CHAT_ID || "";
const BOT_TOKEN = process.env.BOT_TOKEN || "";
const SHOW_LOG = !["false", "disable", "no"].includes(
  (process.env.SHOW_LOG || "true").toLowerCase()
);

if (!SHOW_LOG) {
  console.log = () => {};
  console.error = () => {};
}

function alwaysLog(msg) {
  process.stdout.write(msg + "\n");
}

try {
  fs.mkdirSync(FILE_PATH, { recursive: true });
  console.log(`运行目录已就绪: ${FILE_PATH}`);
} catch (error) {
  console.error(`创建运行目录失败: ${error.message}`);
  process.exit(1);
}

function isValidPort(port) {
  try {
    if (port === null || port === undefined || port === "") return false;
    if (typeof port === "string" && port.trim() === "") return false;
    const portNum = parseInt(port);
    return !isNaN(portNum) && portNum >= 1 && portNum <= 65535;
  } catch (error) {
    return false;
  }
}

function generateRandomName() {
  const characters = "abcdefghijklmnopqrstuvwxyz";
  let result = "";
  for (let i = 0; i < 6; i++) {
    result += characters.charAt(
      Math.floor(Math.random() * characters.length)
    );
  }
  return result;
}

let subContent = null;
let privateKey = "";
let publicKey = "";

const npmName = generateRandomName();
const webName = generateRandomName();
const botName = generateRandomName();
const phpName = generateRandomName();

const npmPath = path.join(FILE_PATH, npmName);
const phpPath = path.join(FILE_PATH, phpName);
const webPath = path.join(FILE_PATH, webName);
const botPath = path.join(FILE_PATH, botName);
const subPath = path.join(FILE_PATH, "sub.txt");
const listPath = path.join(FILE_PATH, "list.txt");
const bootLogPath = path.join(FILE_PATH, "boot.log");
const configPath = path.join(FILE_PATH, "config.json");
const certPath = path.resolve(FILE_PATH, "cert.pem");
const keyPath = path.resolve(FILE_PATH, "private.key");

function deleteNodes() {
  try {
    if (!UPLOAD_URL || !fs.existsSync(subPath)) return;

    const fileContent = fs.readFileSync(subPath, "utf-8");
    const decoded = Buffer.from(fileContent, "base64").toString("utf-8");

    const nodes = decoded.split("\n").filter(line =>
      /(vless|vmess|trojan|hysteria2|socks):\/\//.test(line)
    );

    if (nodes.length === 0) return;

    axios.post(
      `${UPLOAD_URL}/api/delete-nodes`,
      { nodes },
      { headers: { "Content-Type": "application/json" } }
    ).catch(() => {});
  } catch (err) {
    console.error("删除历史节点失败:", err.message);
  }
}

function cleanupOldFiles() {
  try {
    const files = fs.readdirSync(FILE_PATH);

    files.forEach(file => {
      const filePath = path.join(FILE_PATH, file);

      try {
        const stat = fs.statSync(filePath);
        if (stat.isFile()) fs.unlinkSync(filePath);
      } catch (err) {
        // 忽略清理错误
      }
    });
  } catch (err) {
    console.error("清理历史文件失败:", err.message);
  }
}

function generateX25519Keypair() {
  const { publicKey: pubKey, privateKey: privKey } =
    crypto.generateKeyPairSync("x25519");

  const privateKeyRaw = privKey
    .export({ type: "pkcs8", format: "der" })
    .subarray(-32);

  const publicKeyRaw = pubKey
    .export({ type: "spki", format: "der" })
    .subarray(-32);

  return {
    privateKey: privateKeyRaw.toString("base64url"),
    publicKey: publicKeyRaw.toString("base64url")
  };
}

function generateOrLoadKeyPair() {
  const keyFilePath = path.join(FILE_PATH, "key.txt");

  if (fs.existsSync(keyFilePath)) {
    const content = fs.readFileSync(keyFilePath, "utf8");
    const privateKeyMatch = content.match(/PrivateKey:\s*(.*)/);
    const publicKeyMatch = content.match(/PublicKey:\s*(.*)/);

    if (privateKeyMatch && publicKeyMatch) {
      privateKey = privateKeyMatch[1].trim();
      publicKey = publicKeyMatch[1].trim();
      console.log("Private Key:", privateKey);
      console.log("Public Key:", publicKey);
      return;
    }
  }

  const keypair = generateX25519Keypair();
  privateKey = keypair.privateKey;
  publicKey = keypair.publicKey;

  fs.writeFileSync(
    keyFilePath,
    `PrivateKey: ${privateKey}\nPublicKey: ${publicKey}\n`,
    "utf8"
  );

  console.log("Private Key:", privateKey);
  console.log("Public Key:", publicKey);
}

const FALLBACK_EC_KEY =
  "-----BEGIN EC PARAMETERS-----\n" +
  "BggqhkjOPQMBBw==\n" +
  "-----END EC PARAMETERS-----\n" +
  "-----BEGIN EC PRIVATE KEY-----\n" +
  "MHcCAQEEIM4792SEtPqIt1ywqTd/0bYidBqpYV/++siNnfBYsdUYoAoGCCqGSM49\n" +
  "AwEHoUQDQgAE1kHafPj07rJG+HboH2ekAI4r+e6TL38GWASANnngZreoQDF16ARa\n" +
  "/TsyLyFoPkhLxSbehH/NBEjHtSZGaDhMqQ==\n" +
  "-----END EC PRIVATE KEY-----\n";

const FALLBACK_CERT =
  "-----BEGIN CERTIFICATE-----\n" +
  "MIIBejCCASGgAwIBAgIUfWeQL3556PNJLp/veCFxGNj9crkwCgYIKoZIzj0EAwIw\n" +
  "EzERMA8GA1UEAwwIYmluZy5jb20wHhcNMjUwOTE4MTgyMDIyWhcNMzUwOTE2MTgy\n" +
  "MDIyWjATMREwDwYDVQQDDAhiaW5nLmNvbTBZMBMGByqGSM49AgEGCCqGSM49AwEH\n" +
  "A0IABNZB2nz49O6yRvh26B9npACOK/nuky9/BlgEgDZ54Ga3qEAxdegEWv07Mi8h\n" +
  "aD5IS8Um3oR/zQRIx7UmRmg4TKmjUzBRMB0GA1UdDgQWBBTV1cFID7UISE7PLTBR\n" +
  "BfGbgkrMNzAfBgNVHSMEGDAWgBTV1cFID7UISE7PLTBRBfGbgkrMNzAPBgNVHRMB\n" +
  "Af8EBTADAQH/MAoGCCqGSM49BAMCA0cAMEQCIAIDAJvg0vd/ytrQVvEcSm6XTlB+\n" +
  "eQ6OFb9LbLYL9f+sAiAffoMbi4y/0YUSlTtz7as9S8/lciBF5VCUoVIKS+vX2g==\n" +
  "-----END CERTIFICATE-----\n";

function ensureTlsCertificates(certPath, keyPath) {
  if (fs.existsSync(certPath) && fs.existsSync(keyPath)) return;

  fs.mkdirSync(path.dirname(certPath), { recursive: true });

  try {
    execSync("openssl version", { stdio: "ignore" });
    execSync(
      `openssl ecparam -genkey -name prime256v1 -out "${keyPath}"`,
      { stdio: "ignore" }
    );
    execSync(
      `openssl req -new -x509 -days 3650 -key "${keyPath}" -out "${certPath}" -subj "/CN=bing.com"`,
      { stdio: "ignore" }
    );
    return;
  } catch (e) {
    // openssl 不可用时使用备用证书
  }

  fs.writeFileSync(keyPath, FALLBACK_EC_KEY);
  fs.writeFileSync(certPath, FALLBACK_CERT);
}

function getCertificateFingerprint(certPath) {
  try {
    const result = execSync(
      `openssl x509 -noout -fingerprint -sha256 -in "${certPath}"`,
      { encoding: "utf8", timeout: 3000 }
    ).trim();

    const match = result.match(/=(.+)$/);
    if (match && match[1]) return match[1].toUpperCase();
  } catch (e) {
    // 使用 Node.js crypto 兜底
  }

  try {
    const certData = fs.readFileSync(certPath, "utf8");
    const derMatch = certData.match(
      /-----BEGIN CERTIFICATE-----([\s\S]+?)-----END CERTIFICATE-----/
    );

    if (!derMatch) return "";

    const derBase64 = derMatch[1].replace(/\s/g, "");
    const derBuffer = Buffer.from(derBase64, "base64");
    const hash = crypto.createHash("sha256").update(derBuffer).digest("hex");

    return hash.match(/.{2}/g).join(":").toUpperCase();
  } catch (error) {
    console.error("Failed to calculate certificate fingerprint:", error);
    return "";
  }
}

async function generateConfig() {
  const config = {
    log: {
      access: "/dev/null",
      error: "/dev/null",
      loglevel: "none"
    },
    inbounds: [
      {
        tag: "vless-fallback-in",
        port: ARGO_PORT,
        listen: "::",
        protocol: "vless",
        settings: {
          clients: [{ id: UUID, flow: "xtls-rprx-vision" }],
          decryption: "none",
          fallbacks: [
            { dest: 3001 },
            { path: "/vless-argo", dest: 3002 },
            { path: "/vmess-argo", dest: 3003 },
            { path: "/trojan-argo", dest: 3004 }
          ]
        },
        streamSettings: { network: "tcp" }
      },
      {
        tag: "vless-tcp-in",
        port: 3001,
        listen: "127.0.0.1",
        protocol: "vless",
        settings: { clients: [{ id: UUID }], decryption: "none" },
        streamSettings: { network: "tcp", security: "none" }
      },
      {
        tag: "vless-ws-in",
        port: 3002,
        listen: "127.0.0.1",
        protocol: "vless",
        settings: {
          clients: [{ id: UUID, level: 0 }],
          decryption: "none"
        },
        streamSettings: {
          network: "ws",
          security: "none",
          wsSettings: { path: "/vless-argo" }
        },
        sniffing: {
          enabled: true,
          destOverride: ["http", "tls", "quic"],
          metadataOnly: false
        }
      },
      {
        tag: "vmess-ws-in",
        port: 3003,
        listen: "127.0.0.1",
        protocol: "vmess",
        settings: { clients: [{ id: UUID, alterId: 0 }] },
        streamSettings: {
          network: "ws",
          wsSettings: { path: "/vmess-argo" }
        },
        sniffing: {
          enabled: true,
          destOverride: ["http", "tls", "quic"],
          metadataOnly: false
        }
      },
      {
        tag: "trojan-ws-in",
        port: 3004,
        listen: "127.0.0.1",
        protocol: "trojan",
        settings: { clients: [{ password: UUID }] },
        streamSettings: {
          network: "ws",
          security: "none",
          wsSettings: { path: "/trojan-argo" }
        },
        sniffing: {
          enabled: true,
          destOverride: ["http", "tls", "quic"],
          metadataOnly: false
        }
      }
    ],
    dns: { servers: ["https+local://8.8.8.8/dns-query"] },
    outbounds: [
      { protocol: "freedom", tag: "direct" },
      { protocol: "blackhole", tag: "block" }
    ]
  };

  if (isValidPort(REALITY_PORT)) {
    config.inbounds.push({
      tag: "vless-in",
      listen: "::",
      port: parseInt(REALITY_PORT),
      protocol: "vless",
      settings: {
        clients: [{ id: UUID, flow: "xtls-rprx-vision" }],
        decryption: "none"
      },
      streamSettings: {
        network: "raw",
        security: "reality",
        realitySettings: {
          show: false,
          dest: "www.iij.ad.jp:443",
          xver: 0,
          serverNames: ["www.iij.ad.jp"],
          privateKey: privateKey,
          shortIds: [""]
        }
      }
    });
  }

  if (isValidPort(HY2_PORT)) {
    config.inbounds.push({
      tag: "hysteria-in",
      listen: "::",
      port: parseInt(HY2_PORT),
      protocol: "hysteria",
      settings: {
        version: 2,
        clients: [{ auth: UUID }]
      },
      streamSettings: {
        network: "hysteria",
        hysteriaSettings: {
          version: 2,
          masquerade: {
            type: "proxy",
            url: "https://bing.com"
          }
        },
        security: "tls",
        tlsSettings: {
          alpn: ["h3"],
          certificates: [
            {
              certificateFile: certPath,
              keyFile: keyPath
            }
          ]
        }
      }
    });
  }

  if (isValidPort(S5_PORT)) {
    config.inbounds.push({
      tag: "s5-in",
      listen: "::",
      port: parseInt(S5_PORT),
      protocol: "socks",
      settings: {
        auth: "password",
        accounts: [
          {
            user: UUID.substring(0, 8),
            pass: UUID.slice(-12)
          }
        ],
        udp: true
      }
    });
  }

  fs.writeFileSync(
    configPath,
    JSON.stringify(config, null, 2)
  );
}

function getSystemArchitecture() {
  const arch = os.arch();

  if (arch === "arm" || arch === "arm64" || arch === "aarch64") {
    return "arm";
  }

  return "amd";
}

function downloadFile(fileName, fileUrl, callback) {
  const filePath = fileName;
  const tempFilePath = `${filePath}.download`;

  if (!fs.existsSync(FILE_PATH)) {
    fs.mkdirSync(FILE_PATH, { recursive: true });
  }

  const writer = fs.createWriteStream(tempFilePath);

  axios({
    method: "get",
    url: fileUrl,
    responseType: "stream",
    timeout: 60000
  })
    .then(response => {
      response.data.pipe(writer);

      writer.on("finish", () => {
        writer.close(closeError => {
          if (closeError) {
            const errorMessage =
              `Download ${path.basename(filePath)} failed: ${closeError.message}`;
            fs.unlink(tempFilePath, () => {});
            console.error(errorMessage);
            callback(errorMessage);
            return;
          }

          try {
            fs.renameSync(tempFilePath, filePath);
          } catch (renameError) {
            const errorMessage =
              `Download ${path.basename(filePath)} failed: ${renameError.message}`;
            fs.unlink(tempFilePath, () => {});
            console.error(errorMessage);
            callback(errorMessage);
            return;
          }

          console.log(`Download ${path.basename(filePath)} successfully`);
          callback(null, filePath);
        });
      });

      writer.on("error", err => {
        fs.unlink(tempFilePath, () => {});
        const errorMessage =
          `Download ${path.basename(filePath)} failed: ${err.message}`;
        console.error(errorMessage);
        callback(errorMessage);
      });
    })
    .catch(err => {
      fs.unlink(tempFilePath, () => {});
      const errorMessage =
        `Download ${path.basename(filePath)} failed: ${err.message}`;
      console.error(errorMessage);
      callback(errorMessage);
    });
}

async function downloadFilesAndRun() {
  const architecture = getSystemArchitecture();
  const filesToDownload = getFilesForArchitecture(architecture);

  if (filesToDownload.length === 0) {
    console.log("Can't find a file for the current architecture");
    return;
  }

  const downloadPromises = filesToDownload.map(fileInfo => {
    return new Promise((resolve, reject) => {
      const tryDownload = urlIndex => {
        downloadFile(
          fileInfo.fileName,
          fileInfo.fileUrls[urlIndex],
          (err, filePath) => {
            if (!err) {
              resolve(filePath);
              return;
            }

            if (urlIndex + 1 < fileInfo.fileUrls.length) {
              console.log(
                `Retrying ${path.basename(fileInfo.fileName)} from backup source`
              );
              tryDownload(urlIndex + 1);
              return;
            }

            reject(err);
          }
        );
      };

      tryDownload(0);
    });
  });

  try {
    await Promise.all(downloadPromises);
  } catch (err) {
    console.error("Error downloading files:", err);
    return;
  }

  function authorizeFiles(filePaths) {
    const newPermissions = 0o775;

    filePaths.forEach(absoluteFilePath => {
      if (fs.existsSync(absoluteFilePath)) {
        try {
          fs.chmodSync(absoluteFilePath, newPermissions);
          console.log(
            `Empowerment success for ${absoluteFilePath}: ${newPermissions.toString(8)}`
          );
        } catch (err) {
          console.error(`Empowerment failed for ${absoluteFilePath}: ${err}`);
        }
      }
    });
  }

  const filesToAuthorize = NEZHA_PORT
    ? [npmPath, webPath, botPath]
    : [phpPath, webPath, botPath];

  authorizeFiles(filesToAuthorize);

  if (NEZHA_SERVER && NEZHA_KEY) {
    if (!NEZHA_PORT) {
      const port = NEZHA_SERVER.includes(":")
        ? NEZHA_SERVER.split(":").pop()
        : "";

      const tlsPorts = new Set([
        "443", "8443", "2096", "2087", "2083", "2053"
      ]);

      const nezhatls = tlsPorts.has(port) ? "true" : "false";

      const configYaml = `
client_secret: ${NEZHA_KEY}
debug: false
disable_auto_update: true
disable_command_execute: false
disable_force_update: true
disable_nat: false
disable_send_query: false
gpu: false
insecure_tls: true
ip_report_period: 1800
report_delay: 4
server: ${NEZHA_SERVER}
skip_connection_count: true
skip_procs_count: true
temperature: false
tls: ${nezhatls}
use_gitee_to_upgrade: false
use_ipv6_country_code: false
uuid: ${UUID}`;

      fs.writeFileSync(path.join(FILE_PATH, "config.yaml"), configYaml);

      const command =
        `nohup "${phpPath}" -c "${FILE_PATH}/config.yaml" >/dev/null 2>&1 &`;

      try {
        await exec(command);
        console.log(`${phpName} is running`);
        await new Promise(resolve => setTimeout(resolve, 1000));
      } catch (error) {
        console.error(`php running error: ${error}`);
      }
    } else {
      let NEZHA_TLS = "";
      const tlsPorts = ["443", "8443", "2096", "2087", "2083", "2053"];

      if (tlsPorts.includes(NEZHA_PORT)) {
        NEZHA_TLS = "--tls";
      }

      const command =
        `nohup "${npmPath}" -s ${NEZHA_SERVER}:${NEZHA_PORT} -p ${NEZHA_KEY} ${NEZHA_TLS} --disable-auto-update --report-delay 4 --skip-conn --skip-procs >/dev/null 2>&1 &`;

      try {
        await exec(command);
        console.log(`${npmName} is running`);
        await new Promise(resolve => setTimeout(resolve, 1000));
      } catch (error) {
        console.error(`npm running error: ${error}`);
      }
    }
  } else {
    console.log("NEZHA variable is empty,skip running");
  }

  const command1 =
    `nohup "${webPath}" -c "${FILE_PATH}/config.json" >/dev/null 2>&1 &`;

  try {
    await exec(command1);
    console.log(`${webName} is running`);
    await new Promise(resolve => setTimeout(resolve, 1000));
  } catch (error) {
    console.error(`web running error: ${error}`);
  }

  if (fs.existsSync(botPath)) {
    let args;

    if (ARGO_AUTH.match(/^[A-Z0-9a-z=]{120,250}$/)) {
      args =
        `tunnel --edge-ip-version auto --no-autoupdate --protocol http2 run --token ${ARGO_AUTH}`;
    } else if (ARGO_AUTH.match(/TunnelSecret/)) {
      args =
        `tunnel --edge-ip-version auto --config "${path.resolve(FILE_PATH, "tunnel.yml")}" run`;
    } else {
      // Quick Tunnel：先删除旧日志，再启动 cloudflared
      try {
        if (fs.existsSync(bootLogPath)) {
          fs.unlinkSync(bootLogPath);
        }
      } catch (error) {
        console.error("清理旧 boot.log 失败:", error.message);
      }

      args =
        `tunnel --edge-ip-version auto --no-autoupdate --protocol http2 --logfile "${bootLogPath}" --loglevel info --url http://localhost:${ARGO_PORT}`;
    }

    try {
      await exec(
        `nohup "${path.resolve(botPath)}" ${args} >/dev/null 2>&1 &`
      );
      console.log(`${botName} is running`);
      await new Promise(resolve => setTimeout(resolve, 3000));
    } catch (error) {
      console.error("Error executing cloudflared:", error.message);
    }
  } else {
    console.error("cloudflared 文件不存在，无法启动隧道");
  }

  await new Promise(resolve => setTimeout(resolve, 3000));
}

function getFilesForArchitecture(architecture) {
  const baseUrl = architecture === "arm"
    ? "https://arm64.oooen.com"
    : "https://amd64.oooen.com";

  const backupUrl = architecture === "arm"
    ? "https://arm64.ssss.nyc.mn"
    : "https://amd64.ssss.nyc.mn";

  const baseFiles = [
    {
      fileName: webPath,
      fileUrls: [`${baseUrl}/web`, `${backupUrl}/web`]
    },
    {
      fileName: botPath,
      fileUrls: [`${baseUrl}/bot`, `${backupUrl}/bot`]
    }
  ];

  if (NEZHA_SERVER && NEZHA_KEY) {
    if (NEZHA_PORT) {
      baseFiles.unshift({
        fileName: npmPath,
        fileUrls: [`${baseUrl}/agent`, `${backupUrl}/agent`]
      });
    } else {
      baseFiles.unshift({
        fileName: phpPath,
        fileUrls: [`${baseUrl}/v1`, `${backupUrl}/v1`]
      });
    }
  }

  return baseFiles;
}

function argoType() {
  if (!ARGO_AUTH || !ARGO_DOMAIN) {
    console.log("ARGO_DOMAIN or ARGO_AUTH is empty, use quick tunnels");
    return;
  }

  if (ARGO_AUTH.includes("TunnelSecret")) {
    fs.writeFileSync(path.join(FILE_PATH, "tunnel.json"), ARGO_AUTH);

    const tunnelYaml = `
tunnel: ${ARGO_AUTH.split('"')[11]}
credentials-file: ${path.join(FILE_PATH, "tunnel.json")}
protocol: http2

ingress:
  - hostname: ${ARGO_DOMAIN}
    service: http://localhost:${ARGO_PORT}
    originRequest:
      noTLSVerify: true
  - service: http_status:404
`;

    fs.writeFileSync(path.join(FILE_PATH, "tunnel.yml"), tunnelYaml);
  } else {
    console.log(
      `Using token connect to tunnel, please set ${ARGO_PORT} in cloudflare`
    );
  }
}

// 等待 Quick Tunnel 日志，最多等待指定时间
async function waitForQuickTunnelLog(timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    try {
      if (fs.existsSync(bootLogPath)) {
        const content = fs.readFileSync(bootLogPath, "utf-8");

        if (/trycloudflare\.com/i.test(content)) {
          return content;
        }

        if (content.trim()) {
          console.log("已读取 cloudflared 日志，等待隧道域名...");
        }
      }
    } catch (error) {
      console.log("等待 boot.log 写入:", error.message);
    }

    await new Promise(resolve => setTimeout(resolve, 2000));
  }

  // 最后再读取一次日志，便于输出错误信息
  try {
    if (fs.existsSync(bootLogPath)) {
      const finalContent = fs.readFileSync(bootLogPath, "utf-8");
      console.error("Cloudflare 最终日志内容:", finalContent);
      return finalContent;
    }
  } catch (error) {
    console.error("读取最终日志失败:", error.message);
  }

  console.error("等待超时：boot.log 没有生成");
  return "";
}

// 提取 Quick Tunnel 域名
async function extractDomains() {
  // 固定隧道配置
  if (ARGO_AUTH && ARGO_DOMAIN) {
    console.log("ARGO_DOMAIN:", ARGO_DOMAIN);
    await generateLinks(ARGO_DOMAIN);
    return true;
  }

  console.log("开始获取 Cloudflare Quick Tunnel 域名...");

  // 最多尝试启动 3 次，避免无限递归
  for (let attempt = 1; attempt <= 3; attempt++) {
    console.log(`Cloudflare 域名获取尝试：${attempt}/3`);

    const fileContent = await waitForQuickTunnelLog(60000);

    const domainMatch = fileContent.match(
      /https?:\/\/([a-zA-Z0-9-]+\.trycloudflare\.com)/i
    );

    if (domainMatch && domainMatch[1]) {
      const argoDomain = domainMatch[1];

      console.log("ArgoDomain:", argoDomain);

      await generateLinks(argoDomain);
      return true;
    }

    console.error(`第 ${attempt} 次未获取到 trycloudflare.com 域名`);

    if (fileContent) {
      console.error("当前 cloudflared 日志：", fileContent);
    }

    if (attempt < 3) {
      // 只在文件存在时删除，不再触发 ENOENT
      try {
        if (fs.existsSync(bootLogPath)) {
          fs.unlinkSync(bootLogPath);
        }
      } catch (error) {
        console.error("删除旧日志失败:", error.message);
      }

      // 结束旧 cloudflared 进程
      try {
        await exec(
          `pkill -f "[${botName.charAt(0)}]${botName.substring(1)}" >/dev/null 2>&1 || true`
        );
      } catch (error) {
        // 忽略进程不存在
      }

      await new Promise(resolve => setTimeout(resolve, 2000));

      const args =
        `tunnel --edge-ip-version auto --no-autoupdate --protocol http2 --logfile "${bootLogPath}" --loglevel info --url http://localhost:${ARGO_PORT}`;

      try {
        await exec(
          `nohup "${path.resolve(botPath)}" ${args} >/dev/null 2>&1 &`
        );

        console.log("已重新启动 cloudflared，等待新隧道域名...");
      } catch (error) {
        console.error("重新启动 cloudflared 失败:", error.message);
      }

      await new Promise(resolve => setTimeout(resolve, 3000));
    }
  }

  console.error("Cloudflare Quick Tunnel 获取失败，未生成订阅节点。");
  return false;
}

async function getMetaInfo() {
  try {
    const response1 = await axios.get(
      "https://api.ip.sb/geoip",
      {
        headers: { "User-Agent": "Mozilla/5.0" },
        timeout: 5000
      }
    );

    if (
      response1.data &&
      response1.data.country_code &&
      response1.data.isp
    ) {
      return `${response1.data.country_code}-${response1.data.isp}`
        .replace(/\s+/g, "_");
    }
  } catch (error) {
    try {
      const response2 = await axios.get(
        "http://ip-api.com/json",
        {
          headers: { "User-Agent": "Mozilla/5.0" },
          timeout: 5000
        }
      );

      if (
        response2.data &&
        response2.data.status === "success" &&
        response2.data.countryCode &&
        response2.data.org
      ) {
        return `${response2.data.countryCode}-${response2.data.org}`
          .replace(/\s+/g, "_");
      }
    } catch (error2) {
      console.error("获取 ISP 信息失败:", error2.message);
    }
  }

  return "Unknown";
}

async function getServerIP() {
  let serverIP = "";

  try {
    const ipv4Response = await axios.get(
      "http://ipv4.ip.sb",
      { timeout: 5000 }
    );
    serverIP = ipv4Response.data.trim();
  } catch (err) {
    try {
      serverIP = execSync("curl -sm 3 ipv4.ip.sb").toString().trim();
    } catch (curlErr) {
      try {
        const ipv6Response = await axios.get(
          "http://ipv6.ip.sb",
          { timeout: 5000 }
        );
        serverIP = `[${ipv6Response.data.trim()}]`;
      } catch (ipv6AxiosErr) {
        try {
          serverIP =
            `[${execSync("curl -sm 3 ipv6.ip.sb").toString().trim()}]`;
        } catch (ipv6CurlErr) {
          console.error("Failed to get IP address:", ipv6CurlErr.message);
        }
      }
    }
  }

  return serverIP;
}

async function generateLinks(argoDomain) {
  const ISP = await getMetaInfo();
  const nodeName = NAME ? `${NAME}-${ISP}` : ISP;
  const SERVER_IP = await getServerIP();

  return new Promise(resolve => {
    setTimeout(() => {
      const VMESS = {
        v: "2",
        ps: nodeName,
        add: CFIP,
        port: CFPORT,
        id: UUID,
        aid: "0",
        scy: "auto",
        net: "ws",
        type: "none",
        host: argoDomain,
        path: "/vmess-argo?ed=2560",
        tls: "tls",
        sni: argoDomain,
        alpn: "",
        fp: "firefox"
      };

      let subTxt = `
vless://${UUID}@${CFIP}:${CFPORT}?encryption=none&security=tls&sni=${argoDomain}&fp=firefox&type=ws&host=${argoDomain}&path=%2Fvless-argo%3Fed%3D2560#${nodeName}

vmess://${Buffer.from(JSON.stringify(VMESS)).toString("base64")}

trojan://${UUID}@${CFIP}:${CFPORT}?security=tls&sni=${argoDomain}&fp=firefox&type=ws&host=${argoDomain}&path=%2Ftrojan-argo%3Fed%3D2560#${nodeName}
      `;

      if (isValidPort(HY2_PORT)) {
        const fingerprint = getCertificateFingerprint(certPath);
        const fingerprintParam = fingerprint
          ? `&pinSHA256=${encodeURIComponent(fingerprint)}`
          : "";

        const hysteriaNode =
          `\nhysteria2://${UUID}@${SERVER_IP}:${HY2_PORT}/?sni=www.bing.com&insecure=0&alpn=h3&obfs=none${fingerprintParam}#${nodeName}`;

        subTxt += hysteriaNode;
      }

      if (isValidPort(REALITY_PORT)) {
        const vlessNode =
          `\nvless://${UUID}@${SERVER_IP}:${REALITY_PORT}?encryption=none&flow=xtls-rprx-vision&security=reality&sni=www.iij.ad.jp&fp=firefox&pbk=${publicKey}&type=tcp&headerType=none#${nodeName}`;

        subTxt += vlessNode;
      }

      if (isValidPort(S5_PORT)) {
        const S5_AUTH = Buffer.from(
          `${UUID.substring(0, 8)}:${UUID.slice(-12)}`
        ).toString("base64");

        const s5Node =
          `\nsocks://${S5_AUTH}@${SERVER_IP}:${S5_PORT}#${nodeName}`;

        subTxt += s5Node;
      }

      const encodedContent = Buffer.from(subTxt.trim()).toString("base64");

      fs.writeFileSync(subPath, encodedContent, "utf8");
      fs.writeFileSync(listPath, subTxt.trim(), "utf8");

      subContent = encodedContent;

      console.log("节点订阅已生成");
      console.log(`${FILE_PATH}/sub.txt saved successfully`);
      console.log("节点数量:", subTxt.split("\n").filter(line =>
        /(vless|vmess|trojan|hysteria2|socks):\/\//.test(line)
      ).length);

      uploadNodes().catch(error => {
        console.error("上传节点失败:", error.message);
      });

      resolve(subTxt);
    }, 2000);
  });
}

async function uploadNodes() {
  if (UPLOAD_URL && PROJECT_URL) {
    const subscriptionUrl = `${PROJECT_URL}/${SUB_PATH}`;
    const jsonData = {
      subscription: [subscriptionUrl]
    };

    try {
      const response = await axios.post(
        `${UPLOAD_URL}/api/add-subscriptions`,
        jsonData,
        {
          headers: { "Content-Type": "application/json" },
          timeout: 15000
        }
      );

      if (response && response.status === 200) {
        console.log("Subscription uploaded successfully");
        return response;
      }

      return null;
    } catch (error) {
      console.error("Subscription upload failed:", error.message);
      return null;
    }
  }

  if (UPLOAD_URL) {
    if (!fs.existsSync(listPath)) return;

    const content = fs.readFileSync(listPath, "utf-8");

    const nodes = content.split("\n").filter(line =>
      /(vless|vmess|trojan|hysteria2|socks):\/\//.test(line)
    );

    if (nodes.length === 0) return;

    try {
      const response = await axios.post(
        `${UPLOAD_URL}/api/add-nodes`,
        { nodes },
        {
          headers: { "Content-Type": "application/json" },
          timeout: 15000
        }
      );

      if (response && response.status === 200) {
        console.log("Nodes uploaded successfully");
        return response;
      }
    } catch (error) {
      console.error("Node upload failed:", error.message);
    }
  }
}

function cleanFiles() {
  setTimeout(() => {
    const filesToDelete = [
      bootLogPath,
      configPath,
      webPath,
      botPath,
      listPath,
      certPath,
      keyPath
    ];

    if (NEZHA_PORT) {
      filesToDelete.push(npmPath);
    } else if (NEZHA_SERVER && NEZHA_KEY) {
      filesToDelete.push(phpPath);
    }

    // 不删除 sub.txt，保留订阅文件
    filesToDelete.forEach(file => {
      try {
        if (fs.existsSync(file)) fs.unlinkSync(file);
      } catch (error) {
        console.error("清理文件失败:", file, error.message);
      }
    });

    alwaysLog("App is running");
    console.log("Thank you for using this script, enjoy!");
  }, 90000);
}

cleanFiles();

async function sendTelegram() {
  if (!BOT_TOKEN || !CHAT_ID) {
    console.log("TG variables is empty, Skipping push nodes to TG");
    return;
  }

  try {
    if (!fs.existsSync(subPath)) {
      console.log("订阅文件不存在，跳过 Telegram 推送");
      return;
    }

    const message = fs.readFileSync(subPath, "utf8");
    const url = `https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`;
    const escapedName = NAME.replace(/[_*\[\]()~`>#+=|{}.!-]/g, "\\$&");

    const params = {
      chat_id: CHAT_ID,
      text: `**${escapedName}节点推送**\n\`\`\`${message}\`\`\``,
      parse_mode: "MarkdownV2"
    };

    await axios.post(url, null, {
      params,
      timeout: 15000
    });

    console.log("Telegram message sent successfully");
  } catch (error) {
    console.error("Failed to send Telegram message:", error.message);
  }
}

async function AddVisitTask() {
  if (!AUTO_ACCESS || !PROJECT_URL) {
    console.log("Skipping adding automatic access task");
    return;
  }

  try {
    const response = await axios.post(
      "https://oooo.serv00.net/add-url",
      { url: PROJECT_URL },
      {
        headers: { "Content-Type": "application/json" },
        timeout: 15000
      }
    );

    console.log("automatic access task added successfully");
    return response;
  } catch (error) {
    console.error(`Add automatic access task failed: ${error.message}`);
    return null;
  }
}

async function startserver() {
  try {
    cleanupOldFiles();
    argoType();
    deleteNodes();

    if (isValidPort(REALITY_PORT)) {
      generateOrLoadKeyPair();
    }

    if (isValidPort(HY2_PORT)) {
      ensureTlsCertificates(certPath, keyPath);
    }

    await generateConfig();
    await downloadFilesAndRun();

    const domainReady = await extractDomains();

    if (!domainReady) {
      console.error(
        "本次启动未获取到 Cloudflare 域名，订阅暂未生成。请检查 cloudflared 日志。"
      );
      return;
    }

    await sendTelegram();
    await AddVisitTask();
  } catch (error) {
    console.error("Error in startserver:", error);
  }
}

startserver().catch(error => {
  console.error("Unhandled error in startserver:", error);
});

// HTTP 服务器
const server = http.createServer(async (req, res) => {
  const urlPath = req.url.split("?")[0];

  if (urlPath === `/${SUB_PATH}`) {
    if (subContent) {
      res.writeHead(200, {
        "Content-Type": "text/plain; charset=utf-8"
      });
      res.end(subContent);
    } else {
      try {
        const fileContent = fs.readFileSync(subPath, "utf-8");

        res.writeHead(200, {
          "Content-Type": "text/plain; charset=utf-8"
        });
        res.end(fileContent);
      } catch (err) {
        res.writeHead(503, {
          "Content-Type": "text/plain; charset=utf-8"
        });
        res.end(
          "Subscription content not yet available, please try again later."
        );
      }
    }

    return;
  }

  if (urlPath === "/") {
    try {
      const filePath = path.join(__dirname, "index.html");
      const data = await fs.promises.readFile(filePath, "utf8");

      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8"
      });
      res.end(data);
    } catch (err) {
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8"
      });
      res.end(
        `Hello world!<br><br>You can access /${SUB_PATH} (Default: /sub33) to get your nodes!`
      );
    }

    return;
  }

  res.writeHead(404, {
    "Content-Type": "text/plain; charset=utf-8"
  });
  res.end("Not Found");
});

server.listen(PORT, () => {
  alwaysLog(`http server is running on ${PORT}!`);
});

server.on("error", error => {
  alwaysLog(`HTTP server error: ${error.message}`);
});
