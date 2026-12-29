#include <node_api.h>
#include <math.h>
#include <stdint.h>
#include <stddef.h>
extern int32_t material_rows(const float*,size_t,const double*,size_t,uint8_t*,size_t,float*,size_t,
                             uint64_t,uint64_t,uint64_t,uint32_t);
extern int32_t blood_last_trap_code(void);
#define REQUIRE(x) do { if(!(x)){napi_throw_error(env,NULL,#x);return NULL;} } while(0)
#define OK(x) REQUIRE((x)==napi_ok)
static napi_value rows(napi_env env,napi_callback_info info){
  napi_value args[9],v,list;
  size_t argc=9;
  OK(napi_get_cb_info(env,info,&argc,args,NULL,NULL));
  REQUIRE(argc==9);
  uint32_t n,start,end,seed;
  OK(napi_get_value_uint32(env,args[0],&n));
  OK(napi_get_value_uint32(env,args[1],&start));
  OK(napi_get_value_uint32(env,args[2],&end));
  OK(napi_get_value_uint32(env,args[8],&seed));
  double p[9];
  OK(napi_get_value_double(env,args[4],p));
  const char* keys[]={"frequency","gloss","body","glint"};
  for(int i=0;i<4;i++){
    OK(napi_get_named_property(env,args[5],keys[i],&list));
    if(i<2){OK(napi_get_value_double(env,list,p+i+1));}
    else for(int j=0;j<3;j++){
      OK(napi_get_element(env,list,j,&v));
      OK(napi_get_value_double(env,v,p+3*(i-1)+j));
    }
  }
  for(int i=0;i<9;i++) REQUIRE(isfinite(p[i]));
  void* data[3];
  size_t len[3];
  int index[]={3,6,7};
  for(int i=0;i<3;i++){
    napi_typedarray_type type;
    OK(napi_get_typedarray_info(env,args[index[i]],&type,len+i,data+i,NULL,NULL));
    REQUIRE(type==(i==1?napi_uint8_array:napi_float32_array) && data[i]);
  }
  REQUIRE(n>=2 && n<=4096 && start<end && end<=n && len[1]==3*n*n);
  size_t offset=3*n*start,bytes=3*n*(end-start);
  REQUIRE(material_rows(data[0],len[0],p,9,(uint8_t*)data[1]+offset,bytes,data[2],len[2],
                        n,start,end,seed)==0);
  REQUIRE(blood_last_trap_code()==0);
  return NULL;
}
static napi_value init(napi_env env,napi_value exports){
  napi_value fn;
  OK(napi_create_function(env,"rows",4,rows,NULL,&fn));
  OK(napi_set_named_property(env,exports,"rows",fn));
  return exports;
}
NAPI_MODULE(material,init)
