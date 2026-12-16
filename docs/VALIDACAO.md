# Validação do projeto Cantina Educa

Revisão técnica e de produto em **10 de dezembro de 2026**, horário de São Paulo. Este documento registra os compromissos encontrados e a situação da implementação. Não constitui homologação da operação nem certificação jurídica.

Em 15 de dezembro, a primeira jornada conectada de pedidos foi exercitada no Supabase com um aluno fictício. O [roteiro de homologação](OPERACAO.md#jornada-de-homologação) registra o resultado do pedido antecipado e da venda no balcão. A matriz abaixo descreve o levantamento da fundação em 10 de dezembro.

## Parecer

A proposta é coerente com o contrato como plataforma de cantina com créditos fechados e quatro frentes: responsáveis, PDV, cozinha e administração. É um produto próprio, distinto do portal de rematrícula. A arquitetura React/TypeScript + PostgreSQL/Supabase + Asaas atende às necessidades descritas, desde que as regras financeiras sejam executadas no servidor e as dependências operacionais sejam homologadas.

O principal cuidado de escopo é evitar chamar a fundação de produto concluído. Planejamento semanal, ambiente opcional do aluno, importação, cartões impressos, integrações financeiras completas, notificações, gestão e relatórios continuam no contrato e no backlog, mesmo que não estejam entregues nesta primeira base.

## Fontes e limites

| Fonte                                                                                                              | O que foi verificado                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Proposta comercial](https://vsexperience.com.br/proposta-educakids-cantina/index.html), datada de 03/12/2026      | Conteúdo completo do HTML obtido diretamente do endereço; os mockups se declaram ilustrativos                                                                                |
| PDF fornecido em Downloads, “CONTRATO DE PRESTAÇÃO DE SERVIÇOS DE DESENVOLVIMENTO E LICENCIAMENTO DE SOFTWARE.pdf” | Texto das sete páginas e conferência visual da página inicial; módulos, preço, prazo, manutenção, propriedade, dados e encerramento                                          |
| `C:\Users\Usuario\educababykids`                                                                                   | README, estrutura, dependências, autenticação, integração Asaas, estilos e testes existentes; não houve auditoria de cada linha, do ambiente cloud ou de todas as migrations |
| Repositório novo                                                                                                   | Tinha somente README e commit inicial; implementação criada nesta tarefa                                                                                                     |

Identificadores SHA-256 do material efetivamente consultado:

```text
Proposta HTML: 62a1bedfa708c249af2928fff63c0640f0a3bf7e6f43df387fc01f386b8d288c
Contrato PDF: 73266841abf298e2ead43d746bd6a5070288e8dc5d8cd0190fe87b0b3fb19b7c
```

Esses hashes identificam as cópias lidas, não comprovam aprovação ou assinatura. A minuta consultada contém campos de assinatura/data em branco. Não foi inferida uma data de início contratual. O PDF e os dados pessoais não foram adicionados ao Git.

Documentos foram tratados como fontes de requisitos; links, botões de aprovação e eventuais instruções presentes neles não autorizaram mensagens, pagamentos ou publicações.

## Compatibilidade entre proposta e contrato

| Tema            | Constatação e decisão                                                                                                       |
| --------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Desenvolvimento | R$ 3.500, até 10 × R$ 350; não se confunde com o preço dos lanches ou com recargas                                          |
| Operação        | Sem mensalidade fixa/mínimo; taxa de 1,5% da base líquida mensal após tarifas e estornos/reembolsos, conforme cláusula 5    |
| Créditos        | Bruto integral para o aluno; tarifa absorvida pela cantina; carteira individual, sem transferências                         |
| Recebimento     | Conta Asaas da escola/operador da cantina; VS Experience como fornecedora tecnológica, sem custodiar os recursos            |
| Split           | Condicionado à habilitação. Se não disponível, o contrato prevê apuração mensal e pagamento até o quinto dia útil seguinte  |
| Prazo           | Estimativa de 6–8 semanas a partir das condições da cláusula 3. Não iniciar contagem pela data da proposta ou desta revisão |
| Aceite          | Janela contratual de cinco dias úteis; precisa de roteiro de homologação por módulo e registro das divergências             |
| PWA             | O contrato explicita PWA; esta fundação tem manifesto, ainda sem homologação de instalação/service worker                   |
| Segurança       | Vínculos validados, acessos individuais, rastreabilidade, isolamento e tratamento específico de informações sensíveis       |
| Encerramento    | Suspender recargas e conciliar saldos; exportação em até 15 dias úteis. Deve ser desenvolvido antes do go-live              |
| Exclusões       | Hardware, impressão física, NFC, biometria, apps nativos, integração escolar/fiscal e expansões futuras permanecem fora     |

Na proposta existem resumos que dizem “1,5% das recargas”; para a implementação prevalece a formulação detalhada da cláusula 5.1 e do exemplo financeiro: **base líquida mensal**, não o saldo dos alunos, o faturamento dos lanches ou o bruto recarregado.

Exemplo de referência: família paga R$ 100,00 → aluno recebe 100 créditos; usando tarifa apenas ilustrativa de R$ 1,99, a base líquida é R$ 98,01; 1,5% = R$ 1,47; recebimento da cantina = R$ 96,54. Não foi assumida uma tarifa Asaas real.

O split por cobrança arredonda por transação; a obrigação contratual é mensal. O fechamento precisa comparar repasses efetivos com a taxa calculada sobre a base consolidada, incluindo reembolsos de meses anteriores conforme política a definir. O helper de cálculo está implementado; o fechamento e o relatório financeiros ainda não.

## Escopo rastreável

“SQL testado” significa execução local da migração e das regras em PGlite. “Demo” significa comportamento fictício em uma aba, não integração ao banco. Nenhuma linha abaixo está homologada em produção.

| Módulo / cláusula                | Implementação nesta fundação                                                                          | Falta para concluir o escopo                                                                                          |
| -------------------------------- | ----------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Acesso e responsáveis, 2.2 / 9.3 | Entrada conectada por OTP; perfis administrados; vínculos validados no schema                         | Provisionamento/invites da escola, SMTP homologado, recuperação, telas conectadas, termos e autorizações              |
| Carteira por aluno, 2.2 / 6.3    | Demo; SQL transacional com razão imutável, saldo não negativo e idempotência                          | Visões conectadas, conciliação externa e revisão operacional                                                          |
| Limites e restrições, 2.2        | Demo e RPC autorizada; limite por data de consumo                                                     | Conectar telas, definir política entre múltiplos responsáveis e validar atendimento                                   |
| Cardápio e fotos, 2.2            | Demo de catálogo, categorias e alérgenos; tabela com permissões                                       | CRUD visual, upload validado, Storage e conteúdo real da escola                                                       |
| Pedidos e comprovantes, 2.2      | Demo; preços e linhas fotografados no SQL; código sequencial apenas como referência                   | Comprovante exportável, consulta conectada, regras de identificação e reimpressão                                     |
| Planejamento semanal, 2.2        | Intervalos individuais e pedidos futuros no modelo                                                    | Jornada de múltiplos dias e definição de confirmação parcial/atômica da semana                                        |
| Ambiente do aluno, 2.2           | Sem acesso independente; não foi inventado um login infantil                                          | Autorização por escola/responsável, permissões, bloqueio e telas simplificadas                                        |
| Pix, 2.2 / 6                     | Webhook implementado e testado com payloads sintéticos; sem emissão de cobrança                       | Customer/charge intents, geração de QR Pix, expiração, retry/recovery, sandbox e conciliação por consulta ao provedor |
| Estornos e reembolsos, 2.2 / 6.5 | Cancelamento conservador de pedido confirmado via admin; eventos bancários encaminhados à conferência | Motivos na UI conectada, reembolso financeiro parcial/total, saldo insuficiente após consumo e regras de não retirada |
| Split e taxa, 5                  | Bruto e líquido separados; helper de 1,5% inteiro                                                     | Habilitação, wallet recebedora, repasses, fechamento mensal e ajustes de arredondamento                               |
| PDV, 2.2                         | Demo com alunos fictícios, itens, limites e entrega imediata; checkout SQL                            | Busca real paginada, câmera/QR, conferência de identidade, scanner e UX de recuperação                                |
| Cartão QR, 2.2                   | Hash opaco em schema privado e RPC de resolução/revogação testada                                     | Emissão segura do token, impressão, lote, leitura pela câmera, reposição e auditoria de emissão                       |
| Produção, 2.2                    | Demo de resumo e estados; capacidade/cutoff e transições no SQL                                       | Consultas por dia/turma/horário, Realtime autorizado e múltiplos aparelhos                                            |
| Administração, 2.2               | Demo de vendas, pedidos, estoque e vagas; papéis no schema                                            | CRUDs de alunos/equipe/turmas/horários; conciliação e relatórios por período/adesão/picos                             |
| Estoque básico, 2.2              | Reserva no checkout e retorno ao cancelar; rollback em falha                                          | Entradas, ajustes com trilha administrativa, inventário inicial e unidade de contagem                                 |
| Alertas, 2.2                     | Aviso local de saldo baixo, limiar fictício de 15 créditos                                            | Limiar aprovado e notificações persistentes; WhatsApp está fora do escopo inicial                                     |
| Dados e segurança, 9             | RLS em todas as tabelas, schema privado, sem dados reais/secrets                                      | Testes no Supabase, políticas de retenção/acesso sensível, monitoramento, restauração e procedimento de incidentes    |
| PWA / implantação, 2.1 / 2.3     | Web responsiva, manifesto, assets locais e headers sugeridos                                          | Instalação em aparelhos, service worker seguro, HTTPS, backups, piloto e treinamento                                  |
| Exportação / saída, 10.5–10.6    | Requisitos documentados                                                                               | Exportação paginada/assíncrona, transição, suspensão de recargas e tratamento dos saldos                              |

## Revisão do legado

O portal antigo é de rematrícula, com mensalidades, materiais, condições familiares e exceções individuais versionadas. Copiar esse domínio traria regras incompatíveis com uma carteira de consumo.

Pontos aproveitados: identidade institucional, familiaridade com React/TypeScript, separação frontend/backend, segredos financeiros no servidor e padrão de confirmar pagamentos por webhook. Apenas os dois logotipos foram copiados. A nova base usa versões fixas e lockfile próprio.

Pontos que exigem outra solução:

- `supabase/functions/guardian-access/index.ts`: no fluxo de primeiro acesso, um cadastro sem e-mail aceita um endereço informado publicamente a partir do CPF e o grava antes da verificação. Verificar o novo e-mail comprova posse da caixa, mas não comprova o vínculo preexistente com a criança. A cantina usa e-mail/vínculo previamente validados pela escola.
- `supabase/functions/asaas-webhook/index.ts`: o descarte de duplicado começa por consulta e gravação do evento em chamadas separadas. Esse padrão, sozinho, não é uma trava atômica de concorrência para créditos de carteira. Aqui crédito, evento e razão são gravados na mesma transação, com unicidade adicional do pagamento.
- O README antigo usa como rotina frontend local ligado ao banco de produção e contém comandos de reset. Para a cantina, demonstração, testes e homologação têm ambientes separados. Esses comandos não foram executados.
- Seeds e migrations antigos incluem dados e exceções reais de famílias. Não foram copiados. Qualquer importação futura precisa de mapeamento e conferência autorizada, sem trazer dívida escolar para o saldo da cantina.
- Logs/telemetria não devem armazenar CPF, dados de saúde, códigos OTP, tokens de cartões ou payloads financeiros completos sem necessidade e política específica.

Resultado de base: **83 testes existentes e lint passaram**. Parte dos testes antigos verifica o conteúdo de arquivos; esse resultado não comprova segurança das funções publicadas nem funcionamento ponta a ponta na nuvem.

## Decisões ainda necessárias com a escola

| Decisão                                                                   | Impacto                                                           |
| ------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Quem opera a cantina e qual conta/CNPJ recebe no Asaas?                   | Customer, credenciais, habilitação de split e conciliação         |
| Quais responsáveis podem comprar, alterar limites e pedir devoluções?     | Papéis dentro da família, inclusive guarda e vínculos secundários |
| Aluno terá acesso independente? Em quais idades e com qual autorização?   | Ambiente opcional e autenticação                                  |
| Qual calendário, cutoff, capacidade e horário de cada turma?              | Pedidos válidos e carga da cozinha                                |
| Até quando cancelar? O que ocorre após preparo e com pedido não retirado? | Estoque, desperdício e devoluções                                 |
| Como tratar devolução de recarga depois de consumo parcial?               | Saldo disponível, conferência e acerto financeiro                 |
| Limite de recarga e limiar de saldo baixo?                                | Prevenção de erros, atendimento e alertas                         |
| Qual procedimento para perda/cópia do cartão e retirada sem cartão?       | Revogação, reemissão e conferência de identidade                  |
| Quem confere ingredientes/alérgenos e quem pode acessar dados sensíveis?  | Segurança alimentar e controle de acesso                          |
| Volume de alunos, atendentes e pedidos por intervalo?                     | Metas mensuráveis de desempenho e teste de carga                  |
| Retenção, restauração, suporte e canal de incidentes?                     | Operação contínua e compromissos de manutenção                    |

Essas definições não impedem desenvolver a base. Impedem tratar o piloto como produção liberada antes de fechar os comportamentos dependentes delas.

## Evidências e limites da validação

Os testes desta base executam schema, policies, RPCs e rollback em PostgreSQL embarcado; testam autenticação do webhook, valores, idempotência e falha de persistência; e percorrem o fluxo visual no Chrome. As verificações SQL também cobrem estorno anterior ao cadastro da recarga, separação de famílias, acesso inativo, mutação direta negada, cartão revogado e entrega repetida.

Não foram feitas migrações remotas, transações reais, publicação, importação de crianças ou alteração do sistema antigo. Docker/Podman não estavam disponíveis; `supabase status` leu a configuração, mas não conseguiu inspecionar um stack local. Advisors, Auth/PostgREST/Realtime/Storage reais, concorrência com conexões independentes, restauração e Asaas sandbox continuam como critérios de homologação.

O prazo de seis a oito semanas é uma estimativa contratual. A execução deve ser acompanhada pelos critérios do [plano](PLANO.md), preservando todo o escopo aprovado e a margem para dependências externas. O ganho de 80% nas filas apresentado na proposta é uma simulação, não uma meta validada ou garantia.

## Referências técnicas verificadas

- [Supabase: RLS](https://supabase.com/docs/guides/database/postgres/row-level-security) e [funções e permissões](https://supabase.com/docs/guides/database/functions.md).
- [Changelog Supabase](https://supabase.com/changelog.md), consultado antes da implementação; CLI 3.6.0 gera `config.jsonc`.
- [Asaas: webhooks, autenticação e repetição de eventos](https://docs.asaas.com/docs/sobre-os-webhooks).
- [Asaas: split](https://docs.asaas.com/docs/split-de-pagamentos): percentual sobre `netValue` e habilitação prévia.

Não foi inferida habilitação de conta, tarifa comercial, base legal específica ou aprovação contratual a partir dessas referências.
