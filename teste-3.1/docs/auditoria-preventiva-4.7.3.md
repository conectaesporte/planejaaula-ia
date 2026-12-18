# Auditoria preventiva da Beta 4.7.3

Escopo: código da Beta, dados fictícios, autenticação simulada, navegador automatizado e emulador. Nenhuma alteração deve ser implantada no Firebase, nenhum faturamento deve ser habilitado e não se presume acesso à conta real do professor.

| Área | Evidência e tratamento |
| --- | --- |
| Privacidade | Rascunhos, histórico, hábitos da Pipa e cópias individuais têm chaves por conta. A biblioteca geral, turmas, agenda e perfil legados ainda são do navegador; a tela da conta informa isso. Não migrar ou atribuir registros antigos automaticamente. Até existir migração explícita, usar perfis de navegador exclusivos em computadores compartilhados. |
| Integridade local | Listas carregadas em abas antigas poderiam sobrescrever alterações posteriores; verificação da última versão observada bloqueia gravação desatualizada e orienta recarga. Não equivale a uma transação atômica de armazenamento. |
| Login | Firebase Auth solicita persistência local. Revisão corrigiu retomada após erro do observador e reconexão. Teste simulado verifica o fluxo do aplicativo; login Google real, fechamento/reabertura e políticas de armazenamento de iOS/Android requerem validação em dispositivo. A conta não é inferida offline por identificador armazenado. |
| Offline | Cache estático de escopo Beta, sem respostas de conta/API. A navegação passa a usar o shell do worker ativo; aviso de conexão não encobre controles. Primeira visita sem conexão e autorização Google offline não são garantidas. |
| Pipa | Opt-in, expiração lógica de 90 dias, limite de eventos, contexto por turma, disciplina e conta; ações antigas do histórico bloqueadas após mudança de conta. Histórico de conversas é separado da memória e pode conter texto fornecido pelo professor. |
| Integração | Cenário de agenda, turma e plano vinculado após recarga offline; nenhum material real é usado. |
| Desempenho | HTML monolítico (cerca de 600 KiB sem compressão) e BNCC local (cerca de 350 KiB); testes responsivos verificam três dimensões de tela. Medir tempos e memória em aparelhos reais antes de reestruturar os arquivos. |

## Regras Firestore (auditoria estática)

Avaliação indicativa: 4 de 5. As regras versionadas exigem UID correspondente, limitam coleções e permitem somente criação em coleções pedagógicas. Discovery valida criação e atualização, mas a lista de favoritos não valida cada elemento; outros registros aceitam mapas internos flexíveis e não especificam limites de tamanho próprios. São riscos de abuso/corrupção dos próprios dados, não evidência de acesso cruzado. Testes adicionais de Discovery usam emulador e contas fictícias. Não foi verificada a igualdade entre regras versionadas e regras publicadas no ambiente real. A sincronização de materiais permanece desativada.

## Pendências que exigem decisão ou ambiente real

- Planejar migração assistida de biblioteca, agenda, turmas e perfil legados, com confirmação explícita de titularidade, sem perda de originais.
- Validar login com autorização Google real, fechamento do PWA, Android/Chrome e iOS/Safari, modo avião e retorno da rede.
- Medir desempenho em equipamentos de menor capacidade e revisar política de retenção física da memória e histórico.
- Revisar limites/tipos de dados das regras antes de reativar sincronização. Não implantar nenhuma alteração sem autorização.
