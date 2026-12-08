
const http = require("http");
const axios = require("axios");
const os = require("os");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { promisify } = require("util");
const { exec: execCommand, execSync, spawn } = require("child_process");

const exec = promisify(execCommand);

const UPLOAD_URL = process.env.UPLOAD_URL || "";
const PROJECT_URL = process.env.PROJECT_URL || "";
const AUTO_ACCESS = ["1", "true", "yes"].includes(
  String(process.env.AUTO_ACCESS || "").toLowerCase()
);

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
  process.stdout.write(String(msg) + "\n");
}

// 使用系统临时目录
const FILE_PATH = path.join(os.tmpdir(), "laowang");

try {
  fs.mkdirSync(FILE_PATH, { recursive: true });
  fs.accessSync(FILE_PATH, fs.constants.R_OK | fs.constants.W_OK);
  alwaysLog(`运行目录已就绪: ${FILE_PATH}`);
} catch (error) {
  alwaysLog(`创建运行目录失败: ${error.message}`);
  process.exit(1);
}

function isValidPort(port) {
  if (port === null || port === undefined || port === "") return false;
  const n = parseInt(port, 10);
  return Number.isInteger(n) && n >= 1 && n <= 65535;
}

function generateRandomName() {
  const chars = "abcdefghijklmnopqrstuvwxyz";
  let result = "";
  for (let i = 0; i < 6; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
}

let subContent = null;
let privateKey = "";
let publicKey = "";
let cloudflaredProcess = null;
let cloudflaredStartError = null;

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

const certPath = path.join(FILE_PATH, "cert.pem");
const keyPath = path.join(FILE_PATH, "private.key");

// Enzonic 环境诊断
function diagnoseExecutionEnvironment() {
  console.log("========== Enzonic 执行环境诊断 ==========");
  console.log("Node 版本:", process.version);
  console.log("系统架构:", os.arch());
  console.log("当前目录:", process.cwd());
  console.log("临时目录:", os.tmpdir());
  console.log("运行目录:", FILE_PATH);

  try {
    const stat = fs.statSync(FILE_PATH);
    console.log("目录权限:", (stat.mode & 0o777).toString(8));
    console.log("目录可读写检查:");

    fs.accessSync(FILE_PATH, fs.constants.R_OK | fs.constants.W_OK);
    console.log("目录读写正常");
  } catch (error) {
    console.log("目录检查失败:", error.message);
  }

  try {
    const mounts = fs.readFileSync("/proc/mounts", "utf8");
    const lines = mounts.split("\n").filter(line =>
      line.includes("/tmp") ||
      line.includes("/var/task") ||
      line.includes("noexec")
    );

    console.log(
      "挂载信息:\n" + (lines.join("\n") || "没有找到相关挂载信息")
    );
  } catch (error) {
    console.log("读取挂载信息失败:", error.message);
  }

  const testFile = path.join(FILE_PATH, "exec-test.sh");

  try {
    fs.writeFileSync(
      testFile,
      "#!/bin/sh\necho EXEC_TEST_SUCCESS\n",
      "utf8"
    );

    fs.chmodSync(testFile, 0o755);

    console.log(
      "测试脚本权限:",
      (fs.statSync(testFile).mode & 0o777).toString(8)
    );

    try {
      const result = execSync(`"${testFile}"`, {
        encoding: "utf8",
        timeout: 5000,
        stdio: ["ignore", "pipe", "pipe"]
      });

      console.log("直接执行测试成功:", result.trim());
    } catch (error) {
      console.log("直接执行测试失败:", error.message);
      console.log("执行错误代码:", error.code || "未知");
      console.log("执行错误 errno:", error.errno || "未知");
    }

    try {
      const result = execSync(`/bin/sh "${testFile}"`, {
        encoding: "utf8",
        timeout: 5000
      });

      console.log("Shell 执行测试:", result.trim());
    } catch (error) {
      console.log("Shell 执行测试失败:", error.message);
    }
  } catch (error) {
    console.log("创建测试脚本失败:", error.message);
  }

  console.log("========== 环境诊断结束 ==========");
}

function deleteNodes() {
  try {
    if (!UPLOAD_URL || !fs.existsSync(subPath)) return;

    const fileContent = fs.readFileSync(subPath, "utf8");
    const decoded = Buffer.from(fileContent, "base64").toString("utf8");

    const nodes = decoded.split("\n").filter(line =>
      /(vless|vmess|trojan|hysteria2|socks):\/\//.test(line)
    );

    if (!nodes.length) return;

    axios.post(
      `${UPLOAD_URL}/api/delete-nodes`,
      { nodes },
      {
        headers: { "Content-Type": "application/json" },
        timeout: 15000
      }
    ).catch(() => {});
  } catch (error) {
    console.error("删除历史节点失败:", error.message);
  }
}

function cleanupOldFiles() {
  try {
    fs.mkdirSync(FILE_PATH, { recursive: true });

    for (const file of fs.readdirSync(FILE_PATH)) {
      const filePath = path.join(FILE_PATH, file);

      try {
        const stat = fs.statSync(filePath);
        if (stat.isFile()) fs.unlinkSync(filePath);
      } catch (_) {}
    }
  } catch (error) {
    console.error("清理历史文件失败:", error.message);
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
    const privateMatch = content.match(/PrivateKey:\s*(.*)/);
    const publicMatch = content.match(/PublicKey:\s*(.*)/);

    if (privateMatch && publicMatch) {
      privateKey = privateMatch[1].trim();
      publicKey = publicMatch[1].trim();

      console.log("Reality 密钥已读取");
      return;
    }
  }

  const pair = generateX25519Keypair();
  privateKey = pair.privateKey;
  publicKey = pair.publicKey;

  fs.writeFileSync(
    keyFilePath,
    `PrivateKey: ${privateKey}\nPublicKey: ${publicKey}\n`,
    "utf8"
  );

  console.log("Reality 密钥已生成");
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

function ensureTlsCertificates(certFile, keyFile) {
  if (fs.existsSync(certFile) && fs.existsSync(keyFile)) return;

  fs.mkdirSync(path.dirname(certFile), { recursive: true });

  try {
    execSync("openssl version", { stdio: "ignore" });

    execSync(
      `openssl ecparam -genkey -name prime256v1 -out "${keyFile}"`,
      { stdio: "ignore" }
    );

    execSync(
      `openssl req -new -x509 -days 3650 -key "${keyFile}" -out "${certFile}" -subj "/CN=bing.com"`,
      { stdio: "ignore" }
    );
    return;
  } catch (_) {}

  fs.writeFileSync(keyFile, FALLBACK_EC_KEY);
  fs.writeFileSync(certFile, FALLBACK_CERT);
}

function getCertificateFingerprint(certFile) {
  try {
    const result = execSync(
      `openssl x509 -noout -fingerprint -sha256 -in "${certFile}"`,
      { encoding: "utf8", timeout: 3000 }
    ).trim();

    const match = result.match(/=(.+)$/);
    if (match && match[1]) return match[1].toUpperCase();
  } catch (_) {}

  try {
    const certData = fs.readFileSync(certFile, "utf8");
    const match = certData.match(
      /-----BEGIN CERTIFICATE-----([\s\S]+?)-----END CERTIFICATE-----/
    );

    if (!match) return "";

    const der = Buffer.from(match[1].replace(/\s/g, ""), "base64");
    const hash = crypto.createHash("sha256").update(der).digest("hex");

    return hash.match(/.{2}/g).join(":").toUpperCase();
  } catch (error) {
    console.error("计算证书指纹失败:", error.message);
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
        port: Number(ARGO_PORT),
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
        settings: {
          clients: [{ id: UUID }],
          decryption: "none"
        },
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
      port: parseInt(REALITY_PORT, 10),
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
          privateKey,
          shortIds: [""]
        }
      }
    });
  }

  if (isValidPort(HY2_PORT)) {
    config.inbounds.push({
      tag: "hysteria-in",
      listen: "::",
      port: parseInt(HY2_PORT, 10),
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
      port: parseInt(S5_PORT, 10),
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

  fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
}

function getSystemArchitecture() {
  const arch = os.arch();
  return ["arm", "arm64", "aarch64"].includes(arch) ? "arm" : "amd";
}

function downloadFile(fileName, fileUrl, callback) {
  const tempFilePath = `${fileName}.download`;

  fs.mkdirSync(FILE_PATH, { recursive: true });

  const writer = fs.createWriteStream(tempFilePath);
  let callbackCalled = false;

  function finish(error, result) {
    if (callbackCalled) return;
    callbackCalled = true;
    callback(error, result);
  }

  writer.on("error", error => {
    fs.unlink(tempFilePath, () => {});
    finish(`Download ${path.basename(fileName)} failed: ${error.message}`);
  });

  axios({
    method: "get",
    url: fileUrl,
    responseType: "stream",
    timeout: 60000
  }).then(response => {
    response.data.on("error", error => {
      fs.unlink(tempFilePath, () => {});
      finish(`Download ${path.basename(fileName)} failed: ${error.message}`);
    });

    response.data.pipe(writer);

    writer.on("finish", () => {
      writer.close(error => {
        if (error) {
          fs.unlink(tempFilePath, () => {});
          finish(`Download ${path.basename(fileName)} failed: ${error.message}`);
          return;
        }

        try {
          fs.renameSync(tempFilePath, fileName);
          console.log(`Download ${path.basename(fileName)} successfully`);
          finish(null, fileName);
        } catch (renameError) {
          fs.unlink(tempFilePath, () => {});
          finish(`Download ${path.basename(fileName)} failed: ${renameError.message}`);
        }
      });
    });
  }).catch(error => {
    fs.unlink(tempFilePath, () => {});
    finish(`Download ${path.basename(fileName)} failed: ${error.message}`);
  });
}

function writeCloudflaredLog(data) {
  try {
    fs.appendFileSync(bootLogPath, data.toString());
  } catch (error) {
    console.error("写入 boot.log 失败:", error.message);
  }
}

async function stopCloudflared() {
  if (cloudflaredProcess) {
    const oldProcess = cloudflaredProcess;
    cloudflaredProcess = null;

    try {
      if (oldProcess.exitCode === null && oldProcess.signalCode === null) {
        oldProcess.kill("SIGTERM");
      }
    } catch (_) {}

    await new Promise(resolve => {
      if (oldProcess.exitCode !== null || oldProcess.signalCode !== null) {
        resolve();
        return;
      }

      const timer = setTimeout(resolve, 2000);
      oldProcess.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
      oldProcess.once("error", () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
}

async function startCloudflared() {
  await stopCloudflared();

  if (!fs.existsSync(botPath)) {
    throw new Error("cloudflared 二进制文件不存在: " + botPath);
  }

  try {
    fs.chmodSync(botPath, 0o755);
    fs.accessSync(botPath, fs.constants.X_OK);

    const stat = fs.statSync(botPath);

    console.log("cloudflared 执行权限检查通过");
    console.log("cloudflared 文件大小:", stat.size);
    console.log("cloudflared 文件权限:", (stat.mode & 0o777).toString(8));

    if (stat.size < 1000000) {
      throw new Error(
        `cloudflared 文件大小异常: ${stat.size} 字节，可能下载到的不是有效二进制文件`
      );
    }
  } catch (error) {
    throw new Error(`cloudflared 检查失败: ${error.message}`);
  }

  fs.writeFileSync(
    bootLogPath,
    `启动时间: ${new Date().toISOString()}\ncloudflared 路径: ${botPath}\n`,
    "utf8"
  );

  cloudflaredStartError = null;

  let args;

  if (ARGO_AUTH.match(/^[A-Z0-9a-z=]{120,250}$/)) {
    args = [
      "tunnel",
      "--edge-ip-version", "auto",
      "--no-autoupdate",
      "--protocol", "http2",
      "run",
      "--token", ARGO_AUTH
    ];
  } else if (ARGO_AUTH.match(/TunnelSecret/)) {
    args = [
      "tunnel",
      "--edge-ip-version", "auto",
      "--config", path.join(FILE_PATH, "tunnel.yml"),
      "run"
    ];
  } else {
    args = [
      "tunnel",
      "--edge-ip-version", "auto",
      "--no-autoupdate",
      "--protocol", "http2",
      "--loglevel", "debug",
      "--url", `http://127.0.0.1:${ARGO_PORT}`
    ];
  }

  console.log("正在启动 cloudflared...");
  console.log(
    "cloudflared 参数:",
    args.filter(x => x !== ARGO_AUTH).join(" ")
  );

  const child = spawn(botPath, args, {
    cwd: FILE_PATH,
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"]
  });

  cloudflaredProcess = child;

  child.stdout.on("data", data => {
    writeCloudflaredLog(data);
    const message = data.toString().trim();
    if (message) console.log("[cloudflared stdout]", message);
  });

  child.stderr.on("data", data => {
    writeCloudflaredLog(data);
    const message = data.toString().trim();
    if (message) console.log("[cloudflared stderr]", message);
  });

  child.on("error", error => {
    cloudflaredStartError = error;
    writeCloudflaredLog(
      `进程启动错误: ${error.stack || error.message}\n`
    );
    console.error("cloudflared 进程启动错误:", error.message);
  });

  child.on("exit", (code, signal) => {
    writeCloudflaredLog(
      `cloudflared 进程退出，code=${code}, signal=${signal}\n`
    );
    console.error(
      `cloudflared 进程已退出，code=${code}, signal=${signal}`
    );
  });

  await new Promise(resolve => setTimeout(resolve, 2000));

  if (cloudflaredStartError) {
    throw new Error(
      `cloudflared 启动失败: ${cloudflaredStartError.message}`
    );
  }

  if (child.exitCode !== null) {
    throw new Error(
      `cloudflared 启动后退出，exitCode=${child.exitCode}`
    );
  }

  if (fs.existsSync(bootLogPath)) {
    const log = fs.readFileSync(bootLogPath, "utf8");
    console.log("cloudflared 启动日志已捕获，当前长度:", log.length);
  }

  return child;
}

async function downloadFilesAndRun() {
  const architecture = getSystemArchitecture();
  const filesToDownload = getFilesForArchitecture(architecture);

  if (!filesToDownload.length) {
    throw new Error("Can't find a file for the current architecture");
  }

  const downloadPromises = filesToDownload.map(fileInfo => {
    return new Promise((resolve, reject) => {
      const tryDownload = index => {
        downloadFile(
          fileInfo.fileName,
          fileInfo.fileUrls[index],
          (error, filePath) => {
            if (!error) {
              resolve(filePath);
              return;
            }

            if (index + 1 < fileInfo.fileUrls.length) {
              console.log(
                `Retrying ${path.basename(fileInfo.fileName)} from backup source`
              );
              tryDownload(index + 1);
            } else {
              reject(error);
            }
          }
        );
      };

      tryDownload(0);
    });
  });

  const downloadedFiles = await Promise.all(downloadPromises);

  console.log("下载完成的文件:");
  downloadedFiles.forEach(file => console.log(file));

  function authorizeFiles(filePaths) {
    for (const filePath of filePaths) {
      if (!fs.existsSync(filePath)) continue;

      try {
        fs.chmodSync(filePath, 0o755);
        const stat = fs.statSync(filePath);

        console.log(`文件权限检查: ${path.basename(filePath)}`);
        console.log("文件大小:", stat.size);
        console.log("文件权限:", (stat.mode & 0o777).toString(8));

        fs.accessSync(filePath, fs.constants.X_OK);
        console.log(`执行权限检查通过: ${filePath}`);
      } catch (error) {
        console.error(`执行权限检查失败: ${filePath}`);
        console.error("错误代码:", error.code || "未知");
        console.error("错误内容:", error.message);
      }
    }
  }

  const filesToAuthorize = NEZHA_PORT
    ? [npmPath, webPath, botPath]
    : [phpPath, webPath, botPath];

  authorizeFiles(filesToAuthorize);

  if (!fs.existsSync(botPath)) {
    throw new Error("cloudflared 下载完成后文件不存在");
  }

  try {
    fs.chmodSync(botPath, 0o755);
    fs.accessSync(botPath, fs.constants.X_OK);
  } catch (error) {
    throw new Error(
      `cloudflared 执行权限检查失败: ${error.message}`
    );
  }

  if (NEZHA_SERVER && NEZHA_KEY) {
    if (!NEZHA_PORT) {
      const serverPort = NEZHA_SERVER.includes(":")
        ? NEZHA_SERVER.split(":").pop()
        : "";

      const tlsPorts = new Set([
        "443", "8443", "2096", "2087", "2083", "2053"
      ]);

      const nezhatls = tlsPorts.has(serverPort) ? "true" : "false";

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
      } catch (error) {
        console.error(`php running error: ${error.message}`);
      }
    } else {
      const tlsPorts = ["443", "8443", "2096", "2087", "2083", "2053"];
      const nezhaTls = tlsPorts.includes(String(NEZHA_PORT))
        ? "--tls"
        : "";

      const command =
        `nohup "${npmPath}" -s ${NEZHA_SERVER}:${NEZHA_PORT} -p ${NEZHA_KEY} ${nezhaTls} --disable-auto-update --report-delay 4 --skip-conn --skip-procs >/dev/null 2>&1 &`;

      try {
        await exec(command);
        console.log(`${npmName} is running`);
      } catch (error) {
        console.error(`npm running error: ${error.message}`);
      }
    }
  } else {
    console.log("NEZHA variable is empty,skip running");
  }

  const command1 =
    `nohup "${webPath}" -c "${configPath}" >/dev/null 2>&1 &`;

  try {
    await exec(command1);
    console.log(`${webName} is running`);
    await new Promise(resolve => setTimeout(resolve, 1000));
  } catch (error) {
    console.error(`web running error: ${error.message}`);
  }

  if (fs.existsSync(botPath)) {
    await startCloudflared();
    console.log(`${botName} is running`);
  } else {
    throw new Error("cloudflared 文件不存在，无法启动隧道");
  }
}

function getFilesForArchitecture(architecture) {
  const baseUrl = architecture === "arm"
    ? "https://arm64.oooen.com"
    : "https://amd64.oooen.com";

  const backupUrl = architecture === "arm"
    ? "https://arm64.ssss.nyc.mn"
    : "https://amd64.ssss.nyc.mn";

  const files = [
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
      files.unshift({
        fileName: npmPath,
        fileUrls: [`${baseUrl}/agent`, `${backupUrl}/agent`]
      });
    } else {
      files.unshift({
        fileName: phpPath,
        fileUrls: [`${baseUrl}/v1`, `${backupUrl}/v1`]
      });
    }
  }

  return files;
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
    service: http://127.0.0.1:${ARGO_PORT}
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

async function waitForQuickTunnelLog(timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  let lastContent = "";

  while (Date.now() < deadline) {
    try {
      if (fs.existsSync(bootLogPath)) {
        const content = fs.readFileSync(bootLogPath, "utf8");
        lastContent = content;

        const match = content.match(
          /https?:\/\/([a-z0-9-]+\.trycloudflare\.com)/i
        );

        if (match) return content;

        if (content.trim()) {
          const recent = content.trim().split("\n").slice(-3).join("\n");
          console.log("cloudflared 最新日志:", recent);
        }
      }
    } catch (error) {
      console.error("读取 boot.log 失败:", error.message);
    }

    if (cloudflaredStartError) {
      console.error("cloudflared 启动失败，停止等待日志");
      break;
    }

    if (
      cloudflaredProcess &&
      (
        cloudflaredProcess.exitCode !== null ||
        cloudflaredProcess.signalCode !== null
      )
    ) {
      console.error("cloudflared 已退出，停止等待日志");
      break;
    }

    await new Promise(resolve => setTimeout(resolve, 2000));
  }

  if (fs.existsSync(bootLogPath)) {
    lastContent = fs.readFileSync(bootLogPath, "utf8");
    console.error("Cloudflare 最终日志内容:\n", lastContent);
  } else {
    console.error("boot.log 不存在");
  }

  return lastContent;
}

async function extractDomains() {
  if (ARGO_AUTH && ARGO_DOMAIN) {
    console.log("ARGO_DOMAIN:", ARGO_DOMAIN);
    await generateLinks(ARGO_DOMAIN);
    return true;
  }

  console.log("开始获取 Cloudflare Quick Tunnel 域名...");

  for (let attempt = 1; attempt <= 3; attempt++) {
    console.log(`Cloudflare 域名获取尝试：${attempt}/3`);

    const content = await waitForQuickTunnelLog(60000);

    const match = content.match(
      /https?:\/\/([a-z0-9-]+\.trycloudflare\.com)/i
    );

    if (match && match[1]) {
      const domain = match[1];
      console.log("ArgoDomain:", domain);
      await generateLinks(domain);
      return true;
    }

    console.error(`第 ${attempt} 次未获取到 trycloudflare.com 域名`);

    if (attempt < 3) {
      console.log("准备重新启动 cloudflared...");

      try {
        await startCloudflared();
        console.log("cloudflared 已重新启动");
      } catch (error) {
        console.error("重新启动 cloudflared 失败:", error.message);
      }
    }
  }

  console.error("Cloudflare Quick Tunnel 获取失败，未生成订阅节点。");

  if (fs.existsSync(bootLogPath)) {
    console.error("请查看完整日志文件:", bootLogPath);
  }

  return false;
}

async function getMetaInfo() {
  try {
    const response = await axios.get(
      "https://api.ip.sb/geoip",
      {
        headers: { "User-Agent": "Mozilla/5.0" },
        timeout: 5000
      }
    );

    if (
      response.data &&
      response.data.country_code &&
      response.data.isp
    ) {
      return `${response.data.country_code}-${response.data.isp}`
        .replace(/\s+/g, "_");
    }
  } catch (error) {
    try {
      const response = await axios.get(
        "http://ip-api.com/json",
        {
          headers: { "User-Agent": "Mozilla/5.0" },
          timeout: 5000
        }
      );

      if (
        response.data &&
        response.data.status === "success" &&
        response.data.countryCode &&
        response.data.org
      ) {
        return `${response.data.countryCode}-${response.data.org}`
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
    const response = await axios.get(
      "http://ipv4.ip.sb",
      { timeout: 5000 }
    );
    serverIP = response.data.trim();
  } catch (_) {
    try {
      serverIP = execSync("curl -sm 3 ipv4.ip.sb").toString().trim();
    } catch (_) {
      try {
        const response = await axios.get(
          "http://ipv6.ip.sb",
          { timeout: 5000 }
        );
        serverIP = `[${response.data.trim()}]`;
      } catch (_) {
        try {
          serverIP =
            `[${execSync("curl -sm 3 ipv6.ip.sb").toString().trim()}]`;
        } catch (error) {
          console.error("获取服务器 IP 失败:", error.message);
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

        subTxt +=
          `\nhysteria2://${UUID}@${SERVER_IP}:${HY2_PORT}/?sni=www.bing.com&insecure=0&alpn=h3&obfs=none${fingerprintParam}#${nodeName}`;
      }

      if (isValidPort(REALITY_PORT)) {
        subTxt +=
          `\nvless://${UUID}@${SERVER_IP}:${REALITY_PORT}?encryption=none&flow=xtls-rprx-vision&security=reality&sni=www.iij.ad.jp&fp=firefox&pbk=${publicKey}&type=tcp&headerType=none#${nodeName}`;
      }

      if (isValidPort(S5_PORT)) {
        const auth = Buffer.from(
          `${UUID.substring(0, 8)}:${UUID.slice(-12)}`
        ).toString("base64");

        subTxt +=
          `\nsocks://${auth}@${SERVER_IP}:${S5_PORT}#${nodeName}`;
      }

      const cleanText = subTxt.trim();
      const encodedContent = Buffer.from(cleanText).toString("base64");

      fs.writeFileSync(subPath, encodedContent, "utf8");
      fs.writeFileSync(listPath, cleanText, "utf8");

      subContent = encodedContent;

      console.log("节点订阅已生成");
      console.log(`${subPath} saved successfully`);

      const count = cleanText.split("\n").filter(line =>
        /(vless|vmess|trojan|hysteria2|socks):\/\//.test(line)
      ).length;

      console.log("节点数量:", count);

      uploadNodes().catch(error => {
        console.error("上传节点失败:", error.message);
      });

      resolve(cleanText);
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

    const content = fs.readFileSync(listPath, "utf8");
    const nodes = content.split("\n").filter(line =>
      /(vless|vmess|trojan|hysteria2|socks):\/\//.test(line)
    );

    if (!nodes.length) return;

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
  console.log("运行文件保留，不执行定时删除");
}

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
    const escapedName = NAME.replace(/[_*\[\]()~\`>#+=|{}.!-]/g, "\\$&");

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
    diagnoseExecutionEnvironment();

    cleanupOldFiles();
    cleanFiles();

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
        "本次启动未获取到 Cloudflare 域名，订阅暂未生成。"
      );

      if (fs.existsSync(bootLogPath)) {
        console.error("请检查日志文件:", bootLogPath);
        console.error(fs.readFileSync(bootLogPath, "utf8"));
      }

      return;
    }

    await sendTelegram();
    await AddVisitTask();
  } catch (error) {
    console.error("Error in startserver:", error.stack || error.message);
  }
}

startserver().catch(error => {
  console.error("Unhandled error in startserver:", error);
});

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
        const fileContent = fs.readFileSync(subPath, "utf8");

        res.writeHead(200, {
          "Content-Type": "text/plain; charset=utf-8"
        });
        res.end(fileContent);
      } catch (_) {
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
    } catch (_) {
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

server.listen(PORT, "0.0.0.0", () => {
  alwaysLog(`http server is running on ${PORT}!`);
});

server.on("error", error => {
  alwaysLog(`HTTP server error: ${error.message}`);
});
