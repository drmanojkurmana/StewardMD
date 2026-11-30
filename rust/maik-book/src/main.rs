//! Parity/bench CLI: `maik-book-cli <index.mbx> <book.jsonl>`, then one JSON request per stdin line:
//! {"op":"search","req":{...}} -> {"hits":[[s,i],...],"ms":..} ; {"op":"rows","ids":[...]} -> {"rows":[...]}
use std::io::{BufRead, Write};
fn main() {
    let a: Vec<String> = std::env::args().collect();
    if a.len() < 3 { eprintln!("usage: maik-book-cli <index.mbx> <book.jsonl>"); std::process::exit(2); }
    let t0 = std::time::Instant::now();
    let bk = maik_book::Book::open(&a[1], &a[2]).unwrap_or_else(|e| { eprintln!("{e}"); std::process::exit(1) });
    eprintln!("opened {} rows in {:?}", bk.rows(), t0.elapsed());
    let stdout = std::io::stdout();
    let mut o = stdout.lock();
    for line in std::io::stdin().lock().lines() {
        let line = line.unwrap();
        let v: serde_json::Value = serde_json::from_str(&line).unwrap();
        let res = match v["op"].as_str() {
            Some("search") => {
                let r: maik_book::Request = serde_json::from_value(v["req"].clone()).unwrap();
                let t = std::time::Instant::now();
                let hits = bk.search(&r);
                serde_json::json!({ "hits": hits, "ms": t.elapsed().as_secs_f64() * 1000.0 })
            }
            Some("rows") => {
                let ids: Vec<usize> = serde_json::from_value(v["ids"].clone()).unwrap();
                serde_json::json!({ "rows": ids.iter().map(|&i| bk.row(i).unwrap_or("")).collect::<Vec<_>>() })
            }
            _ => serde_json::json!({ "error": "unknown op" }),
        };
        writeln!(o, "{res}").unwrap();
        o.flush().unwrap();
    }
}
