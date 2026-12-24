import json,os,sys,subprocess,concurrent.futures as cf
S=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','assets','raw','polyhaven')
def get(url,dst):
    if os.path.exists(dst): return
    os.makedirs(os.path.dirname(dst),exist_ok=True)
    subprocess.run(['curl','-sSf','--retry','3','-o',dst+'.p',url],check=True); os.rename(dst+'.p',dst)
def files(a): return json.loads(subprocess.run(['curl','-sSf',f'https://api.polyhaven.com/files/{a}'],capture_output=True,check=True).stdout)
if __name__=='__main__':
    res=sys.argv[1]
    jobs=[]
    for a in sys.argv[2:]:
        f=files(a)
        if 'blend' in f:
            r=res if res in f['blend'] else sorted(f['blend'])[0]
            b=f['blend'][r]['blend']; d=f'{S}/{a}'
            jobs.append((b['url'],f'{d}/{a}.blend'))
            for k,v in b.get('include',{}).items(): jobs.append((v['url'],f'{d}/{k}'))
            print(a,r,round((b['size']+sum(v['size'] for v in b.get('include',{}).values()))/1e6,1),'MB')
    with cf.ThreadPoolExecutor(6) as ex: list(ex.map(lambda j:get(*j),jobs))
