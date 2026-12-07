ObjC.import("Quartz");
function run(argv){
  var d=$.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(argv[0]));
  var out=[];
  var a=argv.length>1?parseInt(argv[1]):0, b=argv.length>2?parseInt(argv[2]):d.pageCount-1;
  for(var i=a;i<=b&&i<d.pageCount;i++){ out.push("=====PAGE "+i+"=====\n"+ObjC.unwrap(d.pageAtIndex(i).string)); }
  return out.join("\n");
}
