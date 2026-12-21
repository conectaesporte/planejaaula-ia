# Auditoria estática do acesso administrativo e das cotas — Beta 4.8.0

Base auditada: d134732386b6109d9dc0495668ad7da9533609fd. Escopo: código da API, página de acesso e fluxo de sessão. Nenhuma chamada ao provedor de IA, nenhuma autenticação real, nenhuma publicação do Worker.

## Controles existentes
- Identidade Firebase: token RS256, emissor/audiência do projeto, login Google, e-mail confirmado, UID e estado aprovado no servidor.
- Administrador: UID e e-mail definidos na configuração do servidor, origem restrita, passkey WebAuthn com verificação do usuário, sessão de 10 minutos e prova vinculada à ação para alteração de permissão. Registro de até 50 ações.
- Cota: cinco reservas por UID em dia de Brasília, 400 reservas globais no dia de Brasília e no dia do Pacífico e 15 na janela de 61 segundos. Fila limitada. Bloqueio de cota global precede desconto pessoal; o servidor confere aprovação novamente após a reserva.
- Revisão explícita do texto pela pessoa e triagem heurística de dados pessoais; não equivale a anonimização garantida. Sessão de geração do navegador invalida ações após troca de conta/saída.

## Lacunas e correção proposta
- Testes API e sessão de IA não estavam em workflow dedicado. Acrescentar CI isolado, sem credenciais nem chamadas reais ao provedor.
- Registros incompletos ou corrompidos da cota podiam produzir NaN e invalidar comparações. Validar formato e contadores antes de permitir reserva ou consulta; rejeitar estado inconsistente, não redefinir contadores automaticamente. Abrange cota pessoal e global, incluindo a contagem anterior. Testes de falha sem alteração dos registros.
- Cota contabiliza reservas, não requisições confirmadas pelo provedor; cancelamentos, indisponibilidade ou perda de aprovação depois da reserva podem consumir conservadoramente uma tentativa. Contadores globais iniciaram na ativação; não abrangem outras apps ou chaves do provedor, nem somam retroativamente todo o consumo legado. Não prometer custo zero com base nesses limites.
- O painel esconde os dados e cancela requisições na troca de conta e pagehide; expiração server-side permanece necessária, e não há evidência de revogação imediata da sessão ao fechar a aba.
- Confirmação WebAuthn real, alternância de duas contas autorizadas, revisão de retenção, estado real dos limites e do faturamento e identificação do deploy do Worker seguem pendentes. Não ativar faturamento, não enviar dados reais ou gerar conteúdo para teste.

## Critério de saída
CI verde para testes isolados, revisão do PR e, posteriormente, testes manuais autorizados em ambiente real; publicar Worker somente após confirmar configuração e autorização de custo. Não confundir CI com deploy.
