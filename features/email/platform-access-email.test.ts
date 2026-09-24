import { describe, expect, it } from "vitest";
import { buildPlatformAccessEmail } from "./platform-access-email";

describe("e-mail de acesso à plataforma",()=>{
 it("identifica o convite Servicia e orienta a criação de senha",()=>{const email=buildPlatformAccessEmail({name:"Ademario",actionUrl:"https://example.com/invite",kind:"invite"});expect(email.subject).toContain("Convite de acesso");expect(email.text).toContain("Sistema de Medição de Locações da Servicia");expect(email.text).toContain("definir sua senha");expect(email.text).toContain("https://example.com/invite");});
});
