# Cantina Educa

Fundação da plataforma de cantina da Educa Baby e Kids, criada a partir da proposta de 03/12/2026, do contrato fornecido e da revisão do portal antigo de rematrícula.

**A cantina tem a base escolar importada no Supabase.** O responsável acompanha o extrato e as compras do aluno, configura limites e bloqueia a utilização. No balcão, a leitura do QR da carteirinha identifica o aluno antes de registrar e debitar a venda. O pedido antecipado fica em uma aba própria, com preparo e retirada. A ativação do Pix real depende das credenciais do Asaas e da homologação com o provedor.

## Experimentar

Requer Node.js 24 ou superior.

```powershell
npm ci
npm run dev
```

Abra a aplicação em [http://127.0.0.1:5174](http://127.0.0.1:5174). Com o modo `connected` configurado, siga a [jornada de homologação](docs/OPERACAO.md#jornada-de-homologação).

### Demonstração local

Para explorar os perfis de exemplo sem credenciais, inicie o servidor em modo `demo`:

```powershell
$env:VITE_APP_MODE = 'demo'
npm run dev
```

1. Como **Responsável**, use **Carteira** para recarregar créditos fictícios, acompanhar compras ou bloquear o uso. Para reservar, abra **Pedido antecipado**, escolha os produtos e confirme o intervalo.
2. Em **Trocar perfil → Cozinha**, avance o preparo até ficar pronto.
3. Em **Balcão → Retiradas**, confirme a entrega após conferir o aluno.
4. No **Ponto de venda**, use a carteirinha de teste ou leia o QR com a câmera. Confira o aluno, adicione itens e confirme o débito. Volte ao perfil **Responsável** para consultar o histórico.

O saldo, estoque e histórico se atualizam entre os ambientes **nesta mesma aba**. Atualizar a página reinicia os exemplos. A troca de perfil e a recarga fictícia existem somente no modo de demonstração.

## O que foi entregue

- Portal de demonstração responsivo: dois filhos, carteira, cardápio, carrinho, pedidos, histórico, limites e bloqueios por produto.
- PDV de demonstração, quadro de produção e painel da cantina, compartilhando o mesmo estado.
- Schema PostgreSQL: perfis, vínculos validados, alunos, carteiras, razão imutável, produtos, estoque, intervalos, pedidos, recargas, eventos, auditoria e hashes dos cartões.
- RPCs transacionais: pedido, mudanças de status, devolução de créditos de pedido confirmado, políticas de consumo e resolução de cartão revogável.
- Recarga Pix via Asaas na carteira conectada, com emissão por intenção, reaproveitamento do cadastro do pagador, QR, código copia e cola e crédito integral após confirmação. A ativação usa os segredos do ambiente e um webhook dedicado à cantina. Veja [Recarga Pix](docs/OPERACAO.md#recarga-pix-no-asaas).
- Gestão administrativa conectada com alunos, carteirinhas em lote, revogação, responsáveis, permissões, cardápio com fotografias licenciadas, estoque, intervalos e suspensão de novas operações.
- Fechamento por período, exportações CSV de vendas e recargas reais, cálculo da taxa contratual de 1,5% e conciliação auditada de estorno integral confirmado.
- Acesso por código de e-mail para contas provisionadas. Portal do responsável, preparo na cozinha, retirada e venda direta no balcão com atualização de pedidos em tempo real.
- Testes de domínio, SQL executável e webhook; teste de navegador, responsividade e acessibilidade automatizada da tela inicial.
- Manifesto inicial de PWA e configurações de hospedagem estática. Service worker, instalação validada em aparelhos e operação offline permanecem pendentes.

O levantamento completo e as diferenças entre implementado, demonstrado e pendente estão em [docs/VALIDACAO.md](docs/VALIDACAO.md). Leia também [arquitetura](docs/ARQUITETURA.md), [design system](docs/DESIGN_SYSTEM.md), [plano de entrega](docs/PLANO.md) e [operação](docs/OPERACAO.md).

## Verificações

```powershell
npm run check
npm run test:ui
```

O primeiro comando executa lint, testes e build. Os testes SQL usam PostgreSQL embarcado via PGlite, sem tocar em bancos externos. Isso verifica SQL e RLS, mas **não equivale a um teste de concorrência com múltiplas conexões ou à homologação Supabase/Asaas**.

O teste de navegador usa Chrome no caminho padrão do Windows ou `CHROME_PATH`. Em outros ambientes, instale o Chromium correspondente:

```powershell
npx playwright-core install chromium
npm run test:ui
```

Capturas ficam em `output/screenshots/` e não são versionadas. O workflow em `.github/workflows/ci.yml` prepara as verificações para futuros pushes/PRs; não foi executado no GitHub nesta entrega.

## Modos de execução

| Modo                            | Comportamento                                             |
| ------------------------------- | --------------------------------------------------------- |
| `npm run dev`, sem configuração | Demonstração local                                        |
| `VITE_APP_MODE=demo`            | Demonstração explícita, inclusive no build                |
| `VITE_APP_MODE=connected`       | Autenticação e operação da cantina no Supabase            |
| Build sem modo explícito        | Tela de configuração; não assume demonstração ou produção |

Durante a validação do cliente, a entrada inicial mostra quatro perfis de teste sem e-mail digitado e sem código, inclusive no build conectado com `VITE_TEST_ACCESS=true`. O botão **Trocar perfil** preserva os pedidos e saldos fictícios da aba. Os e-mails de exemplo são apenas identificadores visuais.

Para publicar exclusivamente a demonstração, defina `VITE_APP_MODE=demo`. No modo conectado, **Área restrita da escola** (`?acesso=escola`) abre o acesso por código. Defina `VITE_TEST_ACCESS=false` na hospedagem e gere um novo build quando quiser retornar ao login como entrada principal. O diretório de saída é `dist`.

Para acesso conectado, preencha a URL e uma chave `sb_publishable_...` do Supabase da cantina (`htcunvgjgyjkijkzcoou`). O portal `educababykids` permanece como referência institucional e fonte de cadastros escolares, conforme `AGENTS.md`. Chaves administrativas são exclusivas do backend.

## Decisões de base

- Uma escola/cantina por instalação. Reutilização futura do produto sem adicionar multi-tenancy nesta primeira entrega.
- R$ 1,00 = 1 crédito; cálculos em centavos inteiros. As tarifas não diminuem os créditos do aluno.
- Carteira por aluno, sem transferências entre irmãos. Limite diário considera a data de retirada.
- Dados financeiros só mudam por transação no banco; o navegador nunca define preços reais ou confirma Pix.
- Estornos financeiros entram em conferência. O administrador concilia a devolução integral confirmada pelo Asaas, com histórico imutável, desde que haja saldo suficiente; demais ocorrências continuam na fila de conferência.
- A importação de 19/12/2026 registrou 171 alunos ativos com carteira própria de saldo zero, 121 responsáveis verificados, um administrador escolar e 103 referências de clientes Asaas. Os registros de alunos sem identidade confirmada do responsável estão disponíveis para conferência administrativa. O portal de rematrícula não sofreu alterações.
