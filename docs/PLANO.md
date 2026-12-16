# Plano de entrega e aceite

O prazo contratado de 6–8 semanas depende de assinatura, pagamento e informações necessárias. As semanas abaixo são relativas ao início efetivo; não fixam datas sem comprovar esses marcos.

| Fase                                      | Resultado                                                                               | Critério de saída                                                                                     |
| ----------------------------------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Fundação, esta entrega                    | Validação, demo, domínio, banco, RLS, transações e webhook                              | Instalação reproduzível, verificações locais e lacunas registradas                                    |
| Semana 1: discovery                       | Conta operadora, calendário, responsáveis, regras financeiras/alimentares, volume       | Decisões registradas com responsáveis; escopo e jornadas revisados                                    |
| Semana 2: acesso e cadastro               | Ambiente novo, OTP, provisionamento, importação validada, produtos/fotos, turmas        | Família A não acessa B; nenhuma autoassociação por CPF; lote de importação conferido e reversível     |
| Semanas 3–4: jornadas conectadas          | Carteira, cardápio, pedidos, semana, comprovantes, limites, PDV, QR e KDS               | Pedido real em homologação chega à cozinha e só é entregue uma vez, em aparelhos diferentes           |
| Semana 5: financeiro                      | Pix sandbox, intenções persistentes, recuperação de falhas, eventos, reembolsos e split | Bruto integral ao aluno; pagamento/evento repetido não duplica saldo; fechamento concilia com o Asaas |
| Semana 6: gestão e qualidade              | CRUDs administrativos, estoque, alertas, indicadores, permissões, exportação            | Relatórios reproduzíveis; ajustes auditados; exportação cobre cadastros e histórico                   |
| Semanas 7–8: margem, piloto e implantação | Carga, dispositivos, PWA, backups/restauração, treinamento e operação assistida         | Critérios abaixo aprovados, pendências resolvidas, treinamento registrado                             |

O ambiente do aluno entra na jornada conectada se autorizado pela escola e responsáveis; a ausência de autorização deve ser uma configuração explícita. Planejamento semanal e exportação continuam no escopo, não são módulos adicionais. A margem de semanas não deve esconder dependências externas atrasadas: registrar e comunicar impacto conforme contrato.

## Aceite operacional

- Cadastro: dois responsáveis/alunos de teste em famílias separadas, usuário inativo, turma e matrícula duplicada; importação sem expor CPFs/contatos nos logs.
- Cardápio: disponibilidade real, preço atualizado refletido apenas em pedidos novos; pedido histórico mantém fotografia anterior; foto e informações alimentares válidas.
- Carteira: saldo insuficiente, limite zero, limite por data futura, restrição de produto, estoque esgotado e horário fechado bloqueiam no backend.
- Concorrência: duas conexões comprando o último saldo/unidade/vaga e duas processando o mesmo Pix. Uma única autorização válida, nenhum saldo/estoque/capacidade inconsistente, retry controlado após deadlock.
- Pix: criação recuperável se o provedor responder e a gravação local falhar; pagamento antes do cadastro local; evento repetido/fora de ordem; valor divergente; expiração; consulta de reconciliação e conta de destino corretas.
- Produção: resumo por data/intervalo/turma, estados sincronizados entre aparelhos, queda/retorno de internet, mudança de aluno no PDV, entrega repetida e cartão revogado.
- Cancelamento/reembolso: política da escola aplicada por ator, fase e prazo, com motivo, estorno parcial/total, consumo já realizado e conferência de split.
- Financeiro: crédito bruto não reduzido por tarifa; base líquida mensal, reembolsos, repasse automático ou cobrança mensal e arredondamentos conciliados.
- Segurança: RLS/Storage/Realtime reais, Advisors revisado, chaves secretas ausentes do bundle, rate limits/SMTP, revogação/inativação e acessos de funcionários.
- Experiência: teclado, leitor de tela, contraste, zoom, aparelho de balcão/câmera, Chrome/Safari mobile; instalabilidade PWA e indisponibilidade sem autorização offline de venda.
- Continuidade: backup e restauração ensaiados, canal de incidentes, suporte, procedimento de saldo divergente, exportação e desligamento de novas recargas.

## Homologação e produção

Usar a janela de cinco dias úteis prevista no contrato para registrar divergências de cada módulo e evidências de correção. Primeiro piloto com equipe e famílias autorizadas; depois expansão acompanhada. O prazo é para o escopo contratado completo, e a fundação não deve ser apresentada como aceite final.

Habilitar produção somente depois de conta Asaas/recebedores confirmados, regras operacionais fechadas, homologação financeira e de segurança, dados reais conferidos e treinamento. Manter chave simples de bloqueio de novas recargas/vendas e procedimento de conciliação antes do go-live. Esse mecanismo operacional ainda precisa ser implementado.
