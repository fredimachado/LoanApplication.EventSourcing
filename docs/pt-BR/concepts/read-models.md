# Modelos de leitura e projeções

::: tip Em resumo
Eventos são bons para registrar e ruins para consultar. Por isso o Underwriting, a aplicação web, mantém uma segunda
cópia dos fatos, com o formato da tela: um objeto por pedido, pronto para mostrar. Isso é um modelo de leitura, e a função
que o monta a partir dos eventos é uma projeção. Aqui os dois vivem na memória e são refeitos a cada início.
:::

## O quadro branco na parede {#the-whiteboard-on-the-wall}

O banco guarda cada pedido numa [pasta de papel](/pt-BR/concepts/event-sourcing) cheia de folhas com data. Essa é a
verdade, mas não ajuda quando a gerência pergunta "quantos estão esperando por nós?". Ninguém quer abrir trezentas pastas
para responder isso.

Então a mesa de análise tem um quadro branco: uma linha por pedido, com o nome, o valor, o score e em que pé está. Quando
uma folha nova entra numa pasta, alguém muda a linha.

O quadro é prático, e não é a verdade. Se alguém o apagar sem querer, nada se perde. Você pega as pastas e escreve tudo de
novo. Se o quadro e uma pasta discordam, a pasta está certa.

No software, o quadro é um **modelo de leitura**, dados arrumados para ler. A regra "quando chegar uma verificação de
crédito, escreva o score na linha e mude o status" é uma **projeção**.

## A projeção: entra um evento, sai uma visão nova {#the-projection-one-event-in-a-new-view-out}

O modelo de leitura tem uma `LoanApplicationView` por pedido. A projeção recebe a visão até aqui e um evento, e devolve a
próxima visão:

```csharp
public static LoanApplicationView? Apply(LoanApplicationView? current, IEvent @event, ulong revision) =>
    (current, @event) switch
    {
        // ...
        (not null, CreditChecked e) =>
            Append(current, nameof(CreditChecked), revision, e.Timestamp, $"Credit score {e.Score}")
                with { CreditScore = e.Score, Status = ApplicationStatus.CreditChecked },
        (not null, ManualApprovalRequired e) =>
            Append(current, nameof(ManualApprovalRequired), revision, e.Timestamp, $"Manual review required: {e.Reason}")
                with { Status = ApplicationStatus.PendingManualReview, Reason = e.Reason },
        // ...
        _ => current
    };
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/LoanApplicationProjection.cs)

Leia cada ramo como uma frase: "se conhecemos este pedido e o crédito dele foi verificado, acrescente uma linha ao
histórico, defina o score e mude o status". `Append` acrescenta a linha do histórico e guarda a
[revisão](/pt-BR/concepts/streams) do evento. A parte com `with` copia o record com alguns valores trocados, então a visão
antiga fica como estava.

Passe todos os eventos de um pedido por ela, sempre entregando o último resultado, e você obtém a visão atual. Isso se
chama **fold**, ou reduce, e é tudo o que "reproduzir um stream" significa.

| Evento | Status depois dele |
|---|---|
| `LoanRequested` | `Submitted` |
| `CreditChecked` | `CreditChecked` |
| `ManualApprovalRequired` | `PendingManualReview`, mostrado como "Needs review" |
| `LoanApproved` | `Approved` |
| `LoanDenied` | `Denied` |

A função não chama banco de dados, relógio nem rede. Os mesmos eventos sempre dão a mesma visão, e é isso que torna
seguro reconstruir. A hora em cada linha do histórico vem do evento, não do momento atual.

::: details Eventos que não encaixam
O último ramo, `_ => current`, cobre todo o resto. Um `CreditChecked` de um pedido que ninguém fez dá `null`, e um segundo
`LoanRequested` para um pedido que já existe não muda nada. Há dois testes para o primeiro caso.

Uma projeção não deve discutir com um evento. O evento está guardado, aconteceu, e recusá-lo só impediria o quadro de ser
atualizado. As verificações vêm antes de um evento ser escrito, como mostra
[Regras como funções simples](/pt-BR/concepts/business-rules).
:::

## O store: um dicionário na memória {#the-store-a-dictionary-in-memory}

`LoanApplicationStore` guarda as visões, pelo id do pedido:

```csharp
var current = _applications.GetValueOrDefault(applicationId);
var updated = LoanApplicationProjection.Apply(current, @event, revision);
if (updated is null || ReferenceEquals(updated, current))
    return null;

_applications[applicationId] = updated;
return updated;
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/LoanApplicationStore.cs)

Ele devolve a visão nova quando algo mudou, para que quem chamou possa enviá-la aos navegadores abertos, e `null` quando
nada mudou.

```mermaid
flowchart TB
  K[("KurrentDB<br/>a verdade")] -- "todo evento loanRequest-" --> S["UnderwritingService"]
  S --> P["Projeção<br/>visão + evento = visão nova"]
  P --> M["LoanApplicationStore<br/>na memória"]
  M -- "a lista" --> A["GET /api/applications"]
  M -- "cada mudança" --> B["Navegadores abertos"]
```

Os eventos entram por uma [assinatura catch-up](/pt-BR/concepts/catch-up-subscriptions). Ela começa no primeiro evento já
guardado toda vez que a aplicação web inicia, então a lista é sempre montada do nada.

::: details Ler e escrever ao mesmo tempo
Um único laço em segundo plano escreve no store, um evento depois do outro, enquanto muitas requisições HTTP leem dele.
Duas coisas mantêm isso seguro sem um lock:

- `ConcurrentDictionary` deixa leitores e um escritor trabalharem ao mesmo tempo.
- Uma visão nunca muda depois de pronta. O escritor monta uma nova e a coloca no lugar, então um leitor recebe a visão
  antiga ou a nova, e nunca uma alterada pela metade.

A leitura, a projeção e a escrita são três passos separados. Com dois escritores, um poderia escrever por cima do
trabalho do outro. O comentário acima de `Apply` diz por que isso não acontece aqui: "Only UnderwritingService calls this
(single writer)", ou seja, só um escritor o chama.
:::

## Leitura e escrita seguem caminhos diferentes {#reading-and-writing-take-different-paths}

A aplicação web tem dois caminhos que nunca compartilham um modelo:

- **Escrever** monta um evento e o acrescenta no KurrentDB. Nunca toca na lista da memória.
- **Ler** olha a lista na memória. Nunca pergunta ao KurrentDB.

Eles só se encontram pelos eventos. A aprovação de um analista de crédito vai para o KurrentDB, volta pela assinatura,
passa pela projeção e então aparece na lista. Essa separação se chama
[CQRS](https://martinfowler.com/bliki/CQRS.html), command query responsibility segregation: um modelo para mudar as coisas
e outro para olhar para elas.

O custo é um pequeno atraso entre os dois, assunto de [Consistência eventual](/pt-BR/concepts/consistency). Em troca, cada
lado é simples. O lado da escrita cuida do que é permitido. O lado da leitura pode ter o formato que uma tela precisar.

::: details A decisão lê o modelo de leitura, e aqui isso é seguro
Antes de guardar uma decisão manual, o código confere na memória se o pedido ainda espera por uma pessoa. A rigor, uma
escrita não deveria confiar num modelo de leitura, porque ele pode estar atrasado.

A escrita no stream fecha essa brecha. Ela leva a revisão da visão em que a verificação foi feita, e o KurrentDB a recusa
se o stream já avançou. Uma visão antiga pode custar ao analista uma segunda tentativa. Não pode causar uma segunda
decisão. Veja [Versões e conflitos](/pt-BR/concepts/concurrency).
:::

## Na memória ou num banco de dados? {#in-memory-or-in-a-database}

| | Na memória, como aqui | Guardado num banco |
|---|---|---|
| Depois de reiniciar | Reproduz todos os eventos | Continua do lugar salvo |
| Tempo para iniciar | Cresce com o histórico | Continua curto |
| Mudar o formato | Mude o código e reinicie | Reconstrua a tabela, muitas vezes ao lado da antiga |
| Limite de tamanho | A memória de uma máquina | O disco |
| Consultas | O que você escrever em C# | SQL, índices, busca de texto |
| Várias cópias da aplicação | Cada uma tem a própria lista | Todas leem a mesma |

Para este exemplo, a memória é a melhor escolha. Não há um segundo banco para rodar nem código para manter um marcador e
uma tabela em sintonia. Uma coluna nova na tela é uma mudança numa função, e um reinício a aplica a todos os pedidos já
feitos.

Os limites também são claros. A lista cresce a cada pedido e nada tira os antigos, e cada início lê o histórico inteiro.
`GET /api/applications` devolve todos numa resposta só, sem páginas. [Mais carga](/pt-BR/beyond/scaling) mostra quando
guardar o modelo de leitura e como.

::: details Um modelo de leitura ou vários?
Você pode ter tantos quantas forem as suas perguntas. Um relatório de aprovações por estado seria uma segunda projeção,
com a própria assinatura e o próprio formato. Ele começaria do primeiro evento, e nem os serviços nem o primeiro modelo de
leitura perceberiam.

Essa é a parte do event sourcing de que muita gente sente falta ao voltar para tabelas comuns: você pode decidir hoje o
que quer saber sobre o ano passado.
:::

<div class="deeper">

**Para ir mais fundo:** [A lista por trás da página](/pt-BR/services/underwriting/read-model) percorre o store e o laço que
o alimenta.

</div>

## Saiba mais {#learn-more}

- Microsoft, [Padrão Materialized View](https://learn.microsoft.com/azure/architecture/patterns/materialized-view)
- Martin Fowler, [CQRS](https://martinfowler.com/bliki/CQRS.html)
