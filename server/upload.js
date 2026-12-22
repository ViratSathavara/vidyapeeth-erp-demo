const form=document.querySelector('#entry')
form.addEventListener('submit',event=>{
 event.preventDefault()
 const file=document.querySelector('#file').files[0]
 if(!file||file.size>5242880)return alert('Choose an image up to 5 MB.')
 const reader=new FileReader()
 reader.onerror=()=>alert('Cannot read image.')
 reader.onload=()=>{
  form.elements.image.value=reader.result.split(',')[1]
  form.submit()
 }
 reader.readAsDataURL(file)
})
