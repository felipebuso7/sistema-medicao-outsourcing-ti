import { describe, expect, it } from "vitest";
import { buildPlatformAccessEmail } from "./platform-access-email";

describe("e-mail de acesso à plataforma",()=>{
 it("segue a comunicação oficial do convite OneFlow",()=>{const email=buildPlatformAccessEmail({name:"Ademario",actionUrl:"https://example.com/invite",kind:"invite"});expect(email.subject).toBe("Convite de acesso — OneFlow | Gestão de Outsourcing");expect(email.text).toContain("OneFlow - Gestão de Outsourcing de TI");expect(email.text).toContain("ativar meu acesso e definir senha");expect(email.text).not.toContain("Servicia Facilities Services");expect(email.html).toContain("oneflow-logo-color.png");expect(email.html).toContain("https://example.com/invite");});
});
