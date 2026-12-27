# Chamar um birô de crédito de verdade

::: tip Em resumo
Hoje um score de crédito é um número sorteado, então a consulta é instantânea, grátis e nunca falha. Uma consulta de
verdade é uma chamada a outra empresa pela internet. Ela pode demorar, pode falhar no meio, e cada chamada pode custar
dinheiro. Esta página mostra o que teria de mudar para que uma chamada com falha ou repetida não perca um pedido nem
pague duas vezes.
:::

## A mesa de crédito pega o telefone {#the-clerk-picks-up-the-phone}

No banco de papel, a mesa de crédito agora precisa ligar para um **birô de crédito**, uma empresa que mantém registros
de quem paga as suas dívidas. O birô cobra por pergunta. Às vezes a linha está ocupada. Às vezes a pessoa pergunta, o
birô começa a responder, e a ligação cai. O birô ouviu a pergunta? Ela vai aparecer na conta? É para ligar de novo?

Quem é cuidadoso escreve um bilhete na pasta antes de ligar: "consulta ao birô às 10h14, referência 4711". Se a ligação
cai, liga de novo e diz "é sobre a referência 4711". O birô procura e repete a resposta sem cobrar outra vez.

## O que o código faz hoje {#what-the-code-does-today}

```csharp
var randomCreditScore = Random.Shared.Next(1, 10); // Credit score between 1 and 9
var creditChecked = new CreditChecked(@event.Id, randomCreditScore,
    @event.Customer.NationalId, DateTimeOffset.UtcNow);
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.CreditCheck/CreditCheckService.cs)

Depois disso, o serviço acrescenta o resultado, e o laço em volta dele confirma o evento ao KurrentDB. Se o score ou a
gravação dá erro, o laço [estaciona](/pt-BR/operations/parked-events) o evento na hora, ou seja, põe de lado para uma
pessoa olhar. Há uma exceção. Um conflito de versão conta como "já foi tratado", e o evento é confirmado.

Troque a primeira linha por uma chamada web e quatro suposições deixam de valer:

| Suposição de hoje | Com um birô de verdade |
|---|---|
| Um score não leva tempo | Uma resposta pode levar segundos, ou nunca chegar |
| Uma consulta nunca falha | Redes e outras empresas têm minutos ruins |
| Consultar duas vezes não custa nada | Cada chamada pode ser cobrada e aparecer no histórico de crédito da pessoa |
| Só o id do pedido importa | O birô precisa de dados pessoais, enviados a outra empresa |

## Dê um limite de tempo à chamada {#give-the-call-a-time-limit}

Sem um limite, uma chamada travada segura todos os pedidos atrás dela, porque o Credit Check trata um de cada vez. Há
também um limite do outro lado. O KurrentDB espera 30 segundos por uma resposta sobre um evento e então o entrega de
novo. Uma chamada que demora mais do que isso seria feita duas vezes.

Todo `HttpClient`, a classe do .NET para chamadas web, já recebe neste projeto um
[handler de resiliência padrão](https://learn.microsoft.com/dotnet/core/resilience/http-resilience), vindo dos
[service defaults](/pt-BR/services/apphost) compartilhados. Nada o usa ainda, já que nenhum serviço faz uma chamada web.
Os limites padrão dele são:

| Configuração | Padrão |
|---|---|
| Uma tentativa | 10 segundos |
| Todas as tentativas juntas | 30 segundos |
| Novas tentativas | 3, com pausas crescentes que começam em 2 segundos |

O segundo número é tão longo quanto o limite do próprio KurrentDB. Para este worker, você o reduziria, ou aumentaria o
tempo de espera do grupo de assinatura, para que a chamada sempre desista primeiro.

## Tente de novo, mas não às cegas {#retry-but-not-blindly}

Uma **nova tentativa** (retry) é repetir depois de uma falha. Ela ajuda quando o problema é curto, como um servidor
ocupado. Não ajuda quando o birô diz "este documento de identidade não é válido".

Há uma armadilha aqui. O handler padrão repete **qualquer** tipo de requisição, inclusive `POST`, o tipo que pede ao
servidor para fazer algo. Se o birô fez a consulta e só a resposta se perdeu, uma nova tentativa encomenda uma segunda
consulta. Você pode desligar isso:

```csharp
#pragma warning disable EXTEXP0001
builder.Services.AddHttpClient<CreditBureauClient>()
    .RemoveAllResilienceHandlers() // the one from the service defaults
    .AddStandardResilienceHandler(options => options.Retry.DisableForUnsafeHttpMethods());
#pragma warning restore EXTEXP0001
```

Isto é um esboço e não está no repositório. `CreditBureauClient` seria uma classe sua, que faz a chamada. As duas linhas
`#pragma` são necessárias porque a versão 11.0.1 do pacote marca `RemoveAllResilienceHandlers` e
`DisableForUnsafeHttpMethods` como experimentais, e o compilador trata isso como erro.

A resposta melhor é tornar a repetição inofensiva.

## Pergunte uma vez, mesmo que ligue duas {#ask-once-even-if-you-call-twice}

Uma **chave de idempotência** é uma referência que você escolhe e envia com a requisição. Se a mesma chave chega duas
vezes, o outro lado devolve a primeira resposta e não faz o trabalho de novo. Empresas de pagamento oferecem isso; veja
por exemplo a [descrição da Stripe](https://docs.stripe.com/api/idempotent_requests).

Uma boa chave já existe aqui: o id do pedido. Ele é o mesmo em cada tentativa, também depois de uma queda, e um pedido
precisa de uma consulta. Não crie uma chave aleatória nova dentro do handler. Uma chave nova a cada tentativa não protege
nada.

Se o birô não tem esse recurso, pergunte se dá para procurar uma consulta pela sua própria referência. Se isso também não
for possível, uma pessoa precisa resolver os casos duvidosos.

::: details Mais fundo: por que a verificação de versão não ajuda aqui
Quando o KurrentDB entrega o mesmo evento duas vezes, o segundo `CreditChecked` é recusado, porque o pedido já tem um
evento mais novo. Isso protege a história do pedido. Não protege o dinheiro. O birô é chamado **antes** da gravação,
então a segunda chamada já aconteceu quando o KurrentDB diz não.

Você pode estreitar a brecha lendo o stream do pedido antes de chamar o birô, e pulando a chamada se um `CreditChecked`
já está lá. A brecha não se fecha por completo, porque uma queda ainda pode cair entre a chamada e a gravação. Só a chave
de idempotência cobre isso.
:::

## Anote que você perguntou {#write-down-that-you-asked}

O bilhete na pasta vira um evento. Antes da chamada, acrescente um que diga que uma consulta foi pedida:

```mermaid
flowchart TB
  A["LoanRequested"] --> B["CreditCheckRequested<br/>referência, hora"]
  B --> C{"Chamar o birô"}
  C -- "resposta" --> D["CreditChecked"]
  C -- "sem resposta<br/>após as tentativas" --> E["CreditCheckFailed<br/>motivo"]
  E -- "mais tarde,<br/>ou à mão" --> C
```

Com esses eventos, a história responde perguntas que hoje não consegue responder. Quando perguntamos? Quantas vezes? Este
pedido está esperando o birô, ou ninguém olhou para ele? O analista poderia ver "O birô não respondeu" em vez de um
pedido que fica em **Submitted**.

O passo seguinte precisa então esperar a versão depois de `CreditCheckRequested`, não a que vem depois de
`LoanRequested`. O código que tira a versão esperada do evento entregue muda junto. E quando o KurrentDB entrega
`LoanRequested` pela segunda vez, o worker precisa continuar a partir do próprio bilhete. O laço de hoje entenderia o
conflito de versão como "já foi tratado" e confirmaria o evento, embora ainda não exista nenhum score.

## Quando o birô fica fora por uma hora {#when-the-bureau-is-down-for-an-hour}

Estacionar é a ferramenta errada para isso. Uma hora de problema estacionaria uma hora de pedidos, e alguém teria de
[reenviá-los](/pt-BR/operations/parked-events). Duas escolhas melhores:

- **Vá mais devagar.** Depois de várias falhas seguidas, pare de chamar por um tempo. Isso é um
  [circuit breaker](https://learn.microsoft.com/azure/architecture/patterns/circuit-breaker), e o handler padrão inclui
  um. O worker também precisa fazer uma pausa, para que os eventos esperem no KurrentDB em vez de falhar um por um.
- **Decida sem um score.** Mande o pedido a um analista com a nota de que não há score disponível. Essa é uma decisão de
  negócio, então pergunte ao negócio.

## Dados pessoais saem do prédio {#personal-data-leaves-the-building}

O birô precisa de um nome e de um documento de identidade. Envie só o que ele exige, por uma conexão criptografada, e
mantenha a chave do birô fora do código. Pense também na resposta. Um relatório de crédito completo é muito mais do que
um score, e [um evento é difícil de apagar](/pt-BR/beyond/personal-data). Guarde o score e a referência do birô, não o
relatório.

## O que este projeto acrescentaria primeiro {#what-this-project-would-add-first}

1. Um `CreditBureauClient` atrás de uma interface, com o score sorteado como a versão para a sua própria máquina. O resto
   do exemplo continuaria funcionando sem conta num birô.
2. Um limite de tempo total abaixo de 30 segundos.
3. O id do pedido como chave de idempotência.
4. `CreditCheckFailed` como evento, visível na página, em vez de um evento estacionado que ninguém vê.

## Saiba mais {#learn-more}

- Microsoft, [Build resilient HTTP apps](https://learn.microsoft.com/dotnet/core/resilience/http-resilience)
- Microsoft, [Retry pattern](https://learn.microsoft.com/azure/architecture/patterns/retry)
- NCafe, [Chamar outro serviço diretamente](https://fredimachado.github.io/NCafe/pt-BR/beyond/calling-services)
