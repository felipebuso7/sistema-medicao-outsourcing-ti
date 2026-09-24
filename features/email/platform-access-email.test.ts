import { describe, expect, it } from "vitest";
import { buildPlatformAccessEmail } from "./platform-access-email";

describe("e-mail de acesso à plataforma",()=>{
 it("identifica o convite OneFlow, menciona a Servicia e orienta a criação de senha",()=>{const email=buildPlatformAccessEmail({name:"Ademario",actionUrl:"https://example.com/invite",kind:"invite"});expect(email.subject).toContain("OneFlow Gestão de Outsourcing");expect(email.text).toContain("plataforma da Servicia");expect(email.text).toContain("definir sua senha");expect(email.html).toContain("oneflow-logo-color.png");expect(email.html).toContain("https://example.com/invite");});
});
