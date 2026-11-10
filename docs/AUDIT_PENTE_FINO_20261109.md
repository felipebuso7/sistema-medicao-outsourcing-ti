# OneFlow — Auditoria multidisciplinar

Data: 09/11/2026  
Escopo: engenharia de software, banco de dados, aplicações web, segurança, UI e UX.

## Resultado executivo

O sistema está operacionalmente bem protegido para o fluxo de faturamento: a verificação atual não encontrou vulnerabilidade crítica/alta nas dependências, todas as tabelas públicas avaliadas possuem RLS e há idempotência nas operações financeiras principais. O maior risco remanescente é de escala operacional, não de cálculo imediato: envio em lote ainda é sequencial e a fila persistente completa ainda não foi implementada.

## Achados confirmados

### P0 — nenhum identificado

Não foi encontrado bloqueio crítico confirmado durante esta rodada.

### P1 — engenharia e operação

1. **Envio em lote ainda é síncrono em parte do fluxo.** O envio individual/bulk chama geração de PDF, Google Sheets e provedor de e-mail dentro do ciclo da requisição. O cron possui margem de timeout, mas isso não substitui uma fila persistente.
   - Impacto: tempo de resposta e risco de falha parcial conforme o número de BMs crescer.
   - Recomendação: um job por BM, claim atômico, retentativa, dead-letter e progresso consultável.

2. **Há um agendamento histórico falho sem evidência de entrega.** O único registro `FAILED` atual pertence a um BM já cancelado e não possui `email_log`. Não há evidência de impacto em competência ativa, mas o caso exige reconciliação operacional antes de qualquer reenvio.
   - Recomendação: estado `DELIVERY_UNCONFIRMED`, tela de reconciliação e bloqueio de reenvio automático para BMs cancelados.

3. **Atualização de usuário possui duas fronteiras.** Auth do Supabase e dados de perfil/papel não compartilham a mesma transação. A parte de perfil/papel já é atômica; falha do Auth ainda exige reconciliação manual.
   - Impacto: possibilidade residual de e-mail atualizado com papel não atualizado.
   - Recomendação: saga com compensação e tela de reconciliação administrativa.

### P2 — banco e integridade

4. **Reconciliação financeira semântica deve ser persistida.** Ajuste vinculado a item e ajuste fora de item têm efeitos diferentes. Somar todos os `total_snapshot` diretamente ao total do BM produz falso positivo em alguns históricos.
   - Recomendação: gravar contribuição financeira efetiva por ajuste e snapshot final do BM; bloquear o lote fiscal quando o snapshot divergir.

5. **Migrações agora estão reconciliadas.** O histórico remoto foi alinhado até a 058 após verificar os objetos e aplicar a 056 ausente. O próximo ciclo deve usar `db push` normal, sem SQL manual.

### P2 — web e segurança

6. **Cabeçalhos HTTP de proteção estão ativos.** HSTS, nosniff, frame protection, referrer policy e permissions policy foram publicados e verificados no domínio oficial.

7. **Dependências.** A auditoria atual reporta somente vulnerabilidades moderadas transitivas. Devem ser reavaliadas em cada release, especialmente no caminho de geração XLSX/PDF.

### P2 — UI/UX

8. **Feedback de processamento está consistente na maioria dos fluxos.** Botões críticos possuem estado pendente, ícone ou texto de progresso e mensagens de sucesso/erro.

9. **Manutenibilidade visual.** Há muitos componentes JSX compactados em uma única linha. Isso não é defeito visual confirmado, mas aumenta a probabilidade de inconsistência de espaçamento, acessibilidade e regressões.
   - Recomendação: extrair componentes de formulário, tabela, estado vazio, alerta e ação perigosa para uma biblioteca visual interna.

10. **Homologação visual ainda necessária.** Esta rodada foi estática; não comprova responsividade em dispositivos reais, contraste medido, foco de teclado, leitor de tela ou comportamento em telas muito longas.

## Pontos positivos

- RLS habilitado nas tabelas públicas avaliadas.
- Funções privilegiadas com `search_path` seguro.
- Chaves de idempotência e índices de unicidade em BMs, períodos, fiscal e agendamento.
- PDFs e Sheets possuem proteção de acesso no caminho autenticado.
- Identificador `X-Request-Id` ativo para investigação de incidentes.
- Migrações 047–058 registradas no Supabase remoto.

## Próxima sequência recomendada

1. Implementar fila persistente de e-mails.
2. Criar snapshot financeiro explícito por BM e lote fiscal.
3. Adicionar testes de concorrência para geração, revisão, envio e fechamento.
4. Executar auditoria visual autenticada em desktop, tablet, mobile e teclado.
5. Extrair primitives visuais e padronizar estados de carregamento, erro e vazio.

## Limites desta rodada

Não foi feita alteração de dados financeiros, teste de envio real, simulação de rescisão com dados de cliente nem validação por leitor de tela. Esses itens exigem ambiente controlado e, em alguns casos, autorização operacional específica.
