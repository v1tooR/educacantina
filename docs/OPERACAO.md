# Ambientes e operação

## Demonstração e build

Sem variáveis de ambiente, o desenvolvimento inicia em modo de demonstração. Os dados ficam em memória e cada aba tem sua própria sessão de teste.

`.env.local` é ignorado pelo Git. A entrada de validação do cliente permite escolher um perfil fictício com um toque. Em `VITE_APP_MODE=connected` com `VITE_TEST_ACCESS=true` (padrão temporário), o acesso escolar continua disponível pelo link **Área restrita da escola** (`?acesso=escola`). Para voltar ao login escolar na página inicial, defina `VITE_TEST_ACCESS=false` na hospedagem e gere outro build. `VITE_APP_MODE=demo` oferece apenas os perfis de demonstração. Build sem modo explícito exibe configuração.

Na hospedagem estática, publicar apenas `dist/`, com HTTPS. `.htaccess` atende Apache compatível; `_headers` atende provedores que suportem esse formato. Eles não se aplicam automaticamente ao Vite ou a todos os servidores. Validar os headers no domínio final; acrescentar uma CSP com `connect-src` limitado à instância Supabase/Realtime e `img-src` ao Storage homologado antes da operação real.

## Banco separado

O Supabase CLI 3.6.0 está fixado no lockfile. A configuração usa portas 56320–56324 e inspector 8183, diferentes das 553xx do projeto antigo. `private` não está entre os schemas expostos. Seeds automáticos e Storage estão desabilitados. Não há vínculo remoto gravado.

Com Docker/Podman disponível, em **ambiente local descartável**:

```powershell
npx supabase start
npx supabase db reset --no-seed
npx supabase db advisors --type all --level warn
```

`db reset --no-seed` recria o banco local. O teste sem Docker permanece disponível com `npm test`.

O projeto de homologação `cantina` já tem as migrações desta base. O `.env.local` da estação está em modo `connected`. O acesso anônimo a perfis foi negado no teste da Data API. As versões locais das migrações correspondem ao histórico remoto.

No Auth do projeto de homologação, o cadastro público está desabilitado. O domínio publicado é `https://cantina.colegioeducakids.com.br/`, cujo build está no modo conectado. Confira esse domínio nas URLs permitidas de retorno do Auth, além do ambiente local `http://127.0.0.1:5174`. O SMTP da cantina usa o Resend com o remetente `nao-responda@colegioeducakids.com.br`, uma chave própria e o modelo Magic link or OTP deste repositório. O envio do código foi confirmado na caixa de teste.

## Contas e vínculos

1. A escola valida identidade e endereço de e-mail do responsável fora do formulário público.
2. Administrador autorizado provisiona uma conta no Auth e registra o respectivo UUID em `profiles`, com papel permitido.
3. Importa/confere o aluno e cria carteira com saldo zero. Só uma recarga confirmada gera saldo adquirido.
4. Insere `guardian_students` com o UUID do administrador que validou o vínculo. Não usar metadados editáveis do usuário para autorizar.
5. A conta recebe OTP no e-mail validado. Template em `supabase/templates/magic-link.html` expõe `{{ .Token }}`. No cloud, configurar esse template e SMTP; o config local não aplica as opções automaticamente na nuvem.

O modo conectado lê perfil via RLS e informa quando não houver liberação. Usuários não podem escrever em `profiles` nem escolher o próprio papel. Inativar `profiles.active` nega novas operações no banco mesmo que ainda exista um JWT válido. Encerramento integral de sessão/conta também deve revogar sessões no Auth.

Em 19/12/2026, a escola teve 171 alunos ativos e suas carteiras iniciais de saldo zero importados do Supabase de `educababykids`. O fluxo de Auth provisionou 121 responsáveis com e-mail verificado e um administrador autorizado do portal. Há 148 alunos com acesso familiar disponível, 23 alunos associados a 18 responsáveis pendentes de conferência e 103 referências Asaas reaproveitadas. Nenhum convite foi disparado durante a importação.

No perfil administrativo, use **Gestão → Acessos** para conferir os pendentes, liberar novos usuários, vincular alunos ou inativar perfis. A liberação exige confirmação da escola; o usuário solicita seu próprio código de acesso. **Alunos e cartões** permite cadastrar, inativar e emitir até 50 carteirinhas por lote. Em **Cardápio**, edite preços, registre ajustes de estoque e configure intervalos.

## Jornada de homologação

1. Abra `http://127.0.0.1:5174/?acesso=escola` em três perfis distintos do navegador. Em cada um, use o e-mail provisionado para o papel e o código recebido. Para explorar a demonstração sem código, use a página inicial e os quatro perfis de teste.
2. Como responsável, selecione **Aluno de Homologação** em **Carteira e compras** e use **Adicionar saldo de teste**. A recarga é habilitada por carteira pelo administrador do banco e usa créditos fictícios.
3. Em **Venda no balcão**, use **Abrir câmera** e aponte para o QR da carteirinha de homologação. Você também pode usar **Ler QR pela foto**. Confira o nome, adicione os itens e use **Confirmar e descontar**. Confira o débito e os itens em **Histórico de compras** no portal do responsável.
4. Use **Bloquear compras** no portal e confirme que uma nova venda fica indisponível no balcão. Use **Desbloquear compras** para liberar novamente. Bloqueios financeiros continuam sob controle da cantina.
5. Para reservar um lanche, abra **Pedido antecipado**, escolha os itens e o intervalo e confirme. A cozinha prepara o pedido e o balcão confirma a retirada em **Retiradas**. O débito acontece na confirmação do pedido.

Na rodada de homologação, a carteira partiu de 80 créditos fictícios. O pedido #4801 consumiu 11 créditos e a venda direta #4802 consumiu 7. Ambos foram entregues, com saldo final de 62 créditos. Os intervalos de teste têm datas e horários definidos; novos intervalos serão necessários após o último dia configurado.

### Carteirinha e câmera no celular

Abra o endereço HTTPS da cantina no navegador do celular e permita o acesso à câmera. O navegador solicita preferência pela câmera traseira. O teste no mesmo computador funciona em `http://127.0.0.1:5174`. [Requisitos de acesso à câmera](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)

A carteirinha usa um token opaco associado ao aluno. O QR guarda o token e o Supabase guarda seu hash. Em **Gestão → Alunos e cartões**, selecionar até 50 alunos, emitir, imprimir e concluir o lote. O QR só aparece na emissão. Use **Reemitir** para invalidar o QR perdido e gerar outra via. O QR é validado novamente ao confirmar a venda. O PDF local do primeiro lote contém os 171 cartões individuais e deve ficar sob controle da escola, fora da hospedagem e do repositório.

O cardápio inicial tem cinco produtos com fotos ilustrativas licenciadas: pão de queijo (R$ 5,00), suco de laranja (R$ 6,00), bolo de cenoura (R$ 7,00), salada de frutas (R$ 6,50) e sanduíche de presunto e queijo (R$ 9,00). Estoques, horários e ingredientes devem ser conferidos pela cantina antes da abertura. Há 22 intervalos de retirada nos dias úteis de 15 a 29/01/2027, às 09h30 e 15h, com pedidos até 30 minutos antes e capacidade inicial de 100 por intervalo.

## Recarga Pix no Asaas

O endpoint aceita apenas POST, exige `asaas-access-token` com segredo de ao menos 32 caracteres e limita o corpo a 64 KiB. O header é verificado antes de interpretar o evento. O segredo do webhook não deve ser a API key do Asaas.

`pix-topup` exige uma sessão válida do responsável. `asaas-webhook` usa `verify_jwt=false` e autentica o provedor pelo token do webhook. As RPCs de emissão e conciliação são exclusivas de `service_role`.

Configure os segredos na área **Edge Functions → Secrets** do projeto Supabase da cantina. Use a conta Asaas da escola usada na rematrícula e a credencial do ambiente correspondente.

```text
ASAAS_ENVIRONMENT=sandbox
ASAAS_API_KEY
ASAAS_WEBHOOK_TOKEN
ASAAS_PAYMENT_DUE_DAYS=1
```

1. No Asaas do ambiente escolhido, cadastre um webhook adicional apontando para `/functions/v1/asaas-webhook` na URL do projeto da cantina. Use o mesmo `ASAAS_WEBHOOK_TOKEN` configurado na cantina e mantenha o webhook da rematrícula. Habilite os eventos de cobrança, incluindo pagamento recebido, reembolso e disputa.
2. Os 103 identificadores de pagadores da rematrícula já estão vinculados. Para demais responsáveis, use **Gestão → Acessos → Responsáveis → Verificar pagador**. O backend consulta o ID `cus_...` na conta Asaas configurada e confere o e-mail com o cadastro Auth do responsável. A chave de sandbox e os IDs desse ambiente servem à homologação. [Cadastro de clientes no Asaas](https://docs.asaas.com/docs/criando-um-cliente)
3. Na carteira conectada, gere a recarga, confira o QR e o código copia e cola, simule o recebimento no sandbox e confirme a atualização do saldo. Pix de sandbox usa somente alunos habilitados para recargas de teste. O fluxo mantém a faixa de R$ 10 a R$ 200.

Cada intenção recebe uma referência `cantina-topup:` exclusiva e registra o aluno, o responsável, o pagador Asaas e o valor esperado antes de emitir. Uma tentativa cuja resposta se perdeu consulta a cobrança por essa referência para recuperar o QR. Se o Asaas continuar sem retornar uma cobrança, consulte a referência no painel antes de liberar uma nova emissão para o mesmo aluno. [Retentativas e idempotência](https://docs.asaas.com/docs/retries-and-idempotency)

O receptor só libera saldo em `PAYMENT_RECEIVED` de Pix com status `RECEIVED`, após validar bruto, líquido e recarga correspondente. Persistência e crédito são uma transação. O webhook confirma o recebimento de eventos da rematrícula sem processá-los. Divergências em pagamentos da cantina retornam erro para permitir uma nova entrega.

Eventos de reembolso/disputa entram em `review_required` e bloqueiam a carteira. Em **Gestão → Financeiro**, registre a conferência e, após o evento autenticado `PAYMENT_REFUNDED`, use **Conciliar estorno integral**. O sistema debita o crédito devolvido uma única vez quando houver saldo suficiente e libera a carteira se não houver outras pendências financeiras. Estorno parcial, disputa e crédito já consumido continuam em conferência para resolução pela escola. A confirmação da devolução no provedor depende de acesso à conta Asaas.

O financeiro consulta as vendas e as recargas de produção por período, exclui carteiras de teste dos totais de vendas, calcula a taxa contratual de 1,5% sobre o líquido confirmado e exporta os detalhes completos em CSV por páginas. A conciliação com os extratos efetivos do Asaas ainda deve ser validada em sandbox e na primeira operação autorizada em produção.

O envio do Asaas é repetível; duplicatas são esperadas. Monitorar falhas e fila pausada, incluindo o prazo de retenção informado pelo provedor. A camada de alerta, monitoramento e consulta de reconciliação ainda não foi provisionada. [Referência do Asaas](https://docs.asaas.com/docs/sobre-os-webhooks).

## Dados, backups e saída

O portal em `C:\Users\Usuario\educababykids` e o Supabase `qvbpthrnjzjicorpmywk` são a referência institucional. Importar somente os campos necessários aos alunos ativos, responsáveis e vínculos verificados, incluindo identificadores já existentes de pagadores Asaas. Carteiras da cantina têm saldo próprio. Não copiar tabelas integrais de cobrança, senhas, CPF, endereço, dados de saúde ou dumps escolares. Conferir novas matrículas e mudanças de vínculos antes de atualizar a cantina.

Definir com a controladora: retenção por categoria, acesso a alergias/saúde, logs mínimos, exportação, incidentes e descarte após transição. Os controles de produto não substituem avaliação alimentar pela equipe. Esta entrega não inclui dados de saúde de crianças.

Antes de produção: configurar backup compatível com o volume, testar restauração e registrar responsáveis/tempos acordados. No encerramento, a gestão pode suspender vendas e recargas, conciliar obrigações/saldos e exportar vendas e recargas no prazo contratual. O backup e a restauração de desastre precisam ser validados no plano Supabase contratado.

## Verificação local registrada

- Node.js 24.19.0; dependências fixas e `package-lock.json` novo.
- `npm run check`: lint, testes SQL/domínio/webhook e build.
- Resultado de 19/12/2026: 36 testes passaram; lint e build passaram; entrypoints verificados com Deno. Carteirinhas: 171 QRs decodificados e conferidos no banco, 15 páginas. Painel administrativo conferido em 320, 390 e 1440 px com dados de teste.
- `npm run test:ui`: jornada no Chrome, responsividade 320/390 px, erros de JS/HTTP e axe na tela inicial.
- `npm audit`: sem vulnerabilidades encontradas no momento da verificação.
- Legado: 83 testes e lint passaram. Nenhum comando de escrita remota foi executado.
- `supabase status`: configuração lida; stack não inspecionado por ausência de Docker/Podman.

Resultados locais não validam concorrência com conexões independentes, ambiente cloud, credenciais, fila Asaas, entrega de e-mail, Realtime, Storage, domínio, backups ou instalação em dispositivos. Os critérios estão no [plano de homologação](PLANO.md).
