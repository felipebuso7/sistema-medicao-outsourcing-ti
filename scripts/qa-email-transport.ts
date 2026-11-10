import nodemailer from "nodemailer";

function required(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Variável ${name} ausente.`);
  return value;
}

async function main() {
  const host = required("SMTP_HOST");
  const user = required("SMTP_USER");
  const pass = required("SMTP_PASSWORD");
  const port = Number(process.env.SMTP_PORT?.trim() || "587");
  const secure = (process.env.SMTP_SECURE?.trim() || String(port === 465)).toLowerCase() === "true";
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Porta SMTP inválida.");

  const transport = nodemailer.createTransport({
    host,
    port,
    secure,
    requireTLS: !secure,
    auth: { user, pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });

  await transport.verify();
  console.log(`PASS SMTP_AUTH host=${host} port=${port} secure=${secure}`);
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : "Falha desconhecida.";
  if (message.startsWith("Variável ") && message.endsWith(" ausente.")) {
    console.error(`CONFIG_MISSING SMTP_AUTH. ${message}`);
    process.exitCode = 2;
    return;
  }
  console.error(`FAIL SMTP_AUTH. ${message}`);
  process.exitCode = 1;
});
