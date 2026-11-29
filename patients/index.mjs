import day0 from "./week1-monday.json" with {type:"json"};
import day1 from "./week1-tuesday.json" with {type:"json"};
import day2 from "./week1-wednesday.json" with {type:"json"};
import day3 from "./week1-thursday.json" with {type:"json"};
import day4 from "./week1-friday.json" with {type:"json"};
import day5 from "./week2-monday.json" with {type:"json"};
import day6 from "./week2-tuesday.json" with {type:"json"};
import day7 from "./week2-wednesday.json" with {type:"json"};
import day8 from "./week2-thursday.json" with {type:"json"};
import day9 from "./week2-friday.json" with {type:"json"};

export const patients = [
  ...day0,
  ...day1,
  ...day2,
  ...day3,
  ...day4,
  ...day5,
  ...day6,
  ...day7,
  ...day8,
  ...day9
];
