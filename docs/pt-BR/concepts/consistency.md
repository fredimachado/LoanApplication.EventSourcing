# Consistência eventual

::: tip Em resumo
Quando um analista de crédito aprova um pedido, a decisão é guardada na hora, mas a lista na tela fica sabendo um instante
depois. As duas concordam no final, só não no mesmo momento. Isso é consistência eventual. Esta página mostra de onde vem
o atraso, como a API e a página são honestas sobre ele, e como a aplicação web garante que ninguém nunca veja meia lista.
:::

## O quadro está um passo atrás da pasta {#the-board-is-a-step-behind-the-folder}

No banco, um analista coloca a folha "Aprovado" na [pasta de papel](/pt-BR/concepts/event-sourcing) e vai embora. Alguém
junto ao quadro branco fica sabendo e muda a linha. Por alguns segundos, a pasta diz "aprovado" e o quadro diz "precisa de
análise".

Nenhum dos dois está com defeito. A pasta é a verdade e o quadro vem atrás. Se você olha o quadro nesse momento, vê o
passado. Espere um pouco, olhe de novo, e vê o presente.

Há dois jeitos de lidar com isso. Você pode fazer todos esperarem até o quadro ser atualizado antes de o analista poder
sair. Ou aceita o pequeno atraso e garante que ele não faça mal. Este exemplo aceita.

## De onde vem o atraso {#where-the-delay-comes-from}

Acompanhe uma aprovação:

```mermaid
sequenceDiagram
  participant B as Navegador
  participant U as API do Underwriting
  participant K as KurrentDB
  participant L as Lista na memória
  B->>U: POST decision
  U->>K: Acrescente LoanApproved
  K-->>U: Guardado
  U-->>B: 202 Accepted
  Note over B,L: Daqui até o último passo, a lista está atrasada
  K->>L: LoanApproved, pela assinatura
  L->>B: ApplicationChanged, pela conexão ao vivo
```

A API que guarda o evento não toca na [lista da memória](/pt-BR/concepts/read-models). Ela deixa isso para a assinatura,
que receberia o evento de qualquer forma. Então há um só caminho para dentro da lista, e ele é o mesmo para uma decisão
tomada aqui, um score do Credit Check e um evento do ano passado.

Os workers somam os seus próprios atrasos. Cada um só fica sabendo de um evento depois que o KurrentDB o põe na
[lista por tipo de evento](/pt-BR/concepts/streams), e então faz o seu trabalho e guarda um evento próprio. Por isso um
pedido novo anda pela lista em etapas: Submitted, depois Credit checked, depois um resultado. Cada worker também faz uma
pausa de dois segundos depois de cada evento, então um pedido espera mais quando há outros na frente dele.

## Diga isso: 202 em vez de 200 {#say-so-202-instead-of-200}

O endpoint de decisão responde `202 Accepted`:

```csharp
return Results.Accepted(value: new { id });
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/ApplicationEndpoints.cs)

[202](https://developer.mozilla.org/docs/Web/HTTP/Reference/Status/202) significa "recebi isto, mas o resultado ainda não
aparece". A decisão em si está segura nesse ponto, porque o KurrentDB a guardou. O que não está pronto é a lista. Se você
chamar `GET /api/applications` logo depois do 202, o pedido ainda pode dizer `PendingManualReview`.

A página leva o 202 ao pé da letra. Ela não muda o status por conta própria. Mostra "Decision sent…" (decisão enviada) na
linha, e, quando a atualização ao vivo com o evento novo chega, a linha muda. Se outra pessoa foi mais rápida, a página
nunca mostra uma decisão que não aconteceu.

::: details Três jeitos de uma página lidar com o atraso
| A página | Bom | Ruim |
|---|---|---|
| Finge que deu certo na hora | Parece instantâneo | Precisa voltar atrás se falhou |
| Espera e diz isso, como aqui | Sempre verdade | Um instante de "Decision sent…" |
| Lê de novo até mudar | Dispensa a conexão ao vivo | Muitas requisições inúteis |

O primeiro costuma ser chamado de atualização otimista. É uma boa escolha para um botão de "curtir". Para uma decisão
sobre dinheiro, mostrar algo que ainda não é verdade é uma troca ruim por uma fração de segundo.
:::

## Nunca mostrar meia lista {#never-show-half-a-list}

Há um momento em que a lista não está um pouco atrasada, e sim completamente errada. Quando a aplicação web inicia, a lista
está vazia e todos os eventos são lidos de novo. Quem perguntasse um instante depois poderia receber 40 de 300 pedidos, com
status antigos, e nada avisaria.

Por isso todo endpoint que lê a lista espera antes até ela estar completa:

```csharp
private static async Task<IResult?> WaitForCatchUp(LoanApplicationStore store, CancellationToken ct)
{
    try
    {
        await store.CaughtUp.WaitAsync(CatchUpTimeout, ct);
        return null;
    }
    catch (TimeoutException)
    {
        return Results.Json(new { error = "Read model is still loading" }, statusCode: StatusCodes.Status503ServiceUnavailable);
    }
}
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/ApplicationEndpoints.cs)

`store.CaughtUp` é uma tarefa (task) que termina quando o KurrentDB diz que o passado foi
[lido até o fim](/pt-BR/concepts/catch-up-subscriptions). Depois disso, esperar por ela não custa nada. Nos primeiros
segundos, as requisições esperam até 10 segundos. Se a lista ainda não estiver pronta, a resposta é
[503](https://developer.mozilla.org/docs/Web/HTTP/Reference/Status/503), "volte mais tarde", e a página tenta de novo
depois de 3 segundos.

Uma resposta atrasada e nenhuma resposta são, as duas, melhores do que uma errada que parece certa.

::: details Por que uma tarefa e não uma flag
O código poderia ter usado um `bool` e um laço que olha a cada 100 milissegundos. Um
[`TaskCompletionSource`](https://learn.microsoft.com/dotnet/api/system.threading.tasks.taskcompletionsource) faz isso sem
laço. É uma tarefa que outro código conclui à mão. Cem requisições podem esperar pela mesma, e todas seguem assim que
`MarkCaughtUp` é chamado.

`TrySetResult` em vez de `SetResult` torna uma segunda chamada inofensiva. `RunContinuationsAsynchronously` impede que as
requisições em espera rodem dentro do laço da assinatura, o que seguraria o próximo evento.
:::

::: details A lista pode estar velha sem dizer isso
`CaughtUp` termina uma vez e fica terminada. Se o KurrentDB sumir uma hora depois, a aplicação web continua respondendo
200 com a última lista que conheceu. A leitura ainda funciona, o que é útil, mas nada na resposta ou na página diz que os
dados pararam de andar.

A verificação de saúde em `/health` falha nesse período, porque pergunta ao KurrentDB. Uma lista com dinheiro de verdade
por trás também deveria mostrar a hora da última atualização, ou o quanto está atrasada.
[O que vigiar em produção](/pt-BR/beyond/monitoring) volta a isso.
:::

## O que não é eventual {#what-is-not-eventual}

O atraso está só nas cópias. Algumas coisas são exatas em todos os momentos:

- **Um stream.** Quando o KurrentDB confirmou uma escrita, todos que leem esse stream depois veem o evento. (Isso vale para
  um servidor só, como aqui. Num cluster, um seguidor pode estar um pouco atrás.)
- **A regra "uma decisão".** Quem a verifica é o KurrentDB, no momento da escrita, contra o próprio stream. Uma lista velha
  não consegue contorná-la. Veja [Versões e conflitos](/pt-BR/concepts/concurrency).

Isso dá uma regra útil: uma cópia atrasada serve para mostrar e para uma primeira verificação, mas a última palavra é do
stream. A aplicação web faz assim. Ela usa a lista para dizer não rapidamente e a revisão esperada para dizer sim com
segurança.

## Vale a pena? {#is-it-worth-it}

Um banco de dados com uma tabela não teria esse atraso: escreva a linha, leia a linha. O exemplo abre mão disso e ganha
serviços que não esperam uns pelos outros, uma lista que vem da memória e uma lista que pode ser refeita a qualquer hora.

As pessoas estão acostumadas a um atraso assim. Uma transferência bancária "em processamento" é um. Uma tela que diz
"pronto" e depois muda de ideia é pior do que uma que diz "espere um instante", então o programa precisa dizer qual das
duas coisas é.

<div class="deeper">

**Para ir mais fundo:** [Atualizações ao vivo](/pt-BR/concepts/real-time) mostra como a notícia chega ao navegador, e
[Quebre você mesmo](/pt-BR/run/break-it) deixa você assistir a um reinício e ao replay.

</div>

## Saiba mais {#learn-more}

- Wikipedia, [Eventual consistency](https://en.wikipedia.org/wiki/Eventual_consistency)
- MDN, [202 Accepted](https://developer.mozilla.org/docs/Web/HTTP/Reference/Status/202)
