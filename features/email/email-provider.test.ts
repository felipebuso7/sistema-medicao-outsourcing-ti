import {afterEach,describe,expect,it,vi} from "vitest";
const m=vi.hoisted(()=>({sendMail:vi.fn(),createTransport:vi.fn()}));m.createTransport.mockReturnValue({sendMail:m.sendMail});
vi.mock("nodemailer",()=>({default:{createTransport:m.createTransport}}));
import {getEmailProvider,SmtpEmailProvider} from "./email-provider";
afterEach(()=>{vi.resetAllMocks();m.createTransport.mockReturnValue({sendMail:m.sendMail});vi.unstubAllEnvs()});
const message={to:["destino@example.com"],cc:[],bcc:[],subject:"Boletim de Medição",text:"Segue documento.",attachments:[{filename:"BM.pdf",content:new Uint8Array([1,2]),contentType:"application/pdf"}],idempotencyKey:"10000000-0000-4000-8000-000000000001"};
describe("provedor de e-mail",()=>{
 it("mantém simulação como padrão seguro",()=>expect(getEmailProvider().constructor.name).toBe("DryRunEmailProvider"));
 it("exige configuração completa no modo SMTP",()=>{vi.stubEnv("EMAIL_MODE","smtp");expect(()=>getEmailProvider()).toThrow("SMTP_HOST")});
 it("cria transporte com TLS obrigatório",()=>{Object.entries({EMAIL_MODE:"smtp",SMTP_HOST:"smtp.example.com",SMTP_PORT:"587",SMTP_USER:"user",SMTP_PASSWORD:"secret",SMTP_FROM:"bm@example.com"}).forEach(([k,v])=>vi.stubEnv(k,v));expect(getEmailProvider()).toBeInstanceOf(SmtpEmailProvider);expect(m.createTransport).toHaveBeenCalledWith(expect.objectContaining({secure:false,requireTLS:true,auth:{user:"user",pass:"secret"}}))});
 it("envia PDF com identificador determinístico",async()=>{m.sendMail.mockResolvedValue({messageId:"provider-id",accepted:[message.to[0]],rejected:[]});const result=await new SmtpEmailProvider({sendMail:m.sendMail},"bm@example.com").send(message);expect(result).toMatchObject({provider:"smtp",messageId:"provider-id"});expect(m.sendMail).toHaveBeenCalledWith(expect.objectContaining({messageId:`<${message.idempotencyKey}@example.com>`,headers:{"X-Servicia-Idempotency-Key":message.idempotencyKey},attachments:[expect.objectContaining({filename:"BM.pdf"})]}))});
 it("permite notificação administrativa sem anexo",async()=>{m.sendMail.mockResolvedValue({messageId:"notification-id",accepted:[message.to[0]],rejected:[]});await expect(new SmtpEmailProvider({sendMail:m.sendMail},"bm@example.com").send({...message,attachments:[]})).resolves.toMatchObject({messageId:"notification-id"})});
 it("falha quando o SMTP rejeita destinatário",async()=>{m.sendMail.mockResolvedValue({messageId:"id",accepted:[],rejected:[message.to[0]]});await expect(new SmtpEmailProvider({sendMail:m.sendMail},"bm@example.com").send(message)).rejects.toThrow("não aceitou")});
});
